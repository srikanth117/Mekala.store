const {
  FunctionError,
  createServerServices,
  getHeader,
  resolveAuthFromRequest,
} = require("./appwriteClient");
const { createOrderHandler } = require("./createOrder");
const { updateOrderHandler } = require("./updateOrder");
const { createPaymentHandler } = require("./paymentGateway");
const { trackOrderHandler } = require("./orderTracking");
const { sendNotificationHandler } = require("./sendNotification");
const { notifyCustomersOnOrderStatusChange } = require("./orderStatusNotifications");
const { verifyAdminHandler } = require("./adminAuth");
const {
  adminDashboardHandler,
  adminGetOrderAuditHandler,
  adminGrantAdminAccessHandler,
  adminListCustomersHandler,
  adminListOrdersHandler,
  adminListProductsHandler,
  adminRejectAdminRequestHandler,
  adminDeleteProductHandler,
  adminUpdateProductHandler,
  adminSavePersonalDiscountHandler,
  adminDeletePersonalDiscountHandler,
  adminToggleCustomerStatusHandler,
} = require("./adminDashboard");

const routes = {
  "/createOrder": createOrderHandler,
  "/updateOrder": updateOrderHandler,
  "/adminUpdateOrderStatus": updateOrderHandler,
  "/createPayment": createPaymentHandler,
  "/trackOrder": trackOrderHandler,
  "/sendNotification": sendNotificationHandler,
  "/verifyAdmin": verifyAdminHandler,
  "/adminDashboard": adminDashboardHandler,
  "/adminGetOrderAudit": adminGetOrderAuditHandler,
  "/adminGrantAdminAccess": adminGrantAdminAccessHandler,
  "/adminRejectAdminRequest": adminRejectAdminRequestHandler,
  "/adminListOrders": adminListOrdersHandler,
  "/adminListProducts": adminListProductsHandler,
  "/adminUpdateProduct": adminUpdateProductHandler,
  "/adminDeleteProduct": adminDeleteProductHandler,
  "/adminListCustomers": adminListCustomersHandler,
  "/adminSavePersonalDiscount": adminSavePersonalDiscountHandler,
  "/adminDeletePersonalDiscount": adminDeletePersonalDiscountHandler,
  "/adminToggleCustomerStatus": adminToggleCustomerStatusHandler,
};

function parseBody(req) {
  if (req?.bodyJson && typeof req.bodyJson === "object") return req.bodyJson;
  if (typeof req?.body === "string" && req.body.trim()) {
    try {
      return JSON.parse(req.body);
    } catch {
      return {};
    }
  }
  return {};
}

module.exports = async ({ req, res, log, error }) => {
  const services = createServerServices(req);
  const eventHeader = String(getHeader(req, "x-appwrite-event") || "");

  if (eventHeader.includes(".collections.orders.documents.") || eventHeader.includes(".tables.orders.rows.")) {
    const orderPayload = parseBody(req);
    const result = await notifyCustomersOnOrderStatusChange({
      order: orderPayload,
      ...services,
      log,
      error,
    });
    return res.json(result, 200);
  }

  const body = parseBody(req);
  const rawPath = req?.path && req.path !== "/" ? req.path : (body.action ? `/${String(body.action).replace(/^\//, "")}` : "/");
  const normalizedPath = `/${String(rawPath).replace(/^\/+/, "").split("?")[0]}`;
  const handler = routes[normalizedPath];

  if (!handler) {
    return res.json({ ok: false, code: "not-found", message: `Unknown function action: ${normalizedPath}` }, 404);
  }

  try {
    const auth = await resolveAuthFromRequest(req, services.users);
    const result = await handler({
      req,
      auth,
      data: body.data && typeof body.data === "object" ? body.data : body,
      ...services,
      log,
      error,
    });
    return res.json({ ok: true, data: result }, 200);
  } catch (err) {
    if (err instanceof FunctionError) {
      return res.json({ ok: false, code: err.code, message: err.message }, err.statusCode);
    }
    error?.(`Function "${normalizedPath}" failed: ${err?.message || err}`);
    return res.json({
      ok: false,
      code: "internal",
      message: "The order service encountered an unexpected error. Check Appwrite Function logs.",
    }, 500);
  }
};
