import {
  COLLECTIONS,
  Query,
  appwriteConfig,
  executeStoreFunction,
  getAppwriteTablesDB,
} from "./appwrite.js";
import { getCurrentUser } from "./authService.js";
import { getProducts, products as defaultProducts } from "./productService.js";

function toIsoString(value) {
  if (!value) return "";
  return typeof value === "string" ? value : "";
}

export async function verifyAdmin() {
  const user = await getCurrentUser();
  if (!user) {
    const error = new Error("Sign in to continue.");
    error.code = "auth/unauthenticated";
    throw error;
  }
  if (Array.isArray(user.labels) && user.labels.includes("admin")) {
    return { isAdmin: true, uid: user.uid };
  }
  try {
    const profile = await getAppwriteTablesDB().getRow({
      databaseId: appwriteConfig.databaseId,
      tableId: COLLECTIONS.users,
      rowId: user.uid,
    });
    if (profile?.role !== "admin") {
      const error = new Error("This account does not have administrator access.");
      error.code = "auth/admin-required";
      throw error;
    }
    return { isAdmin: true, uid: user.uid };
  } catch (error) {
    if (error?.code === "auth/admin-required") throw error;
    if (error?.code === 404 || error?.code === 401 || error?.code === 403) {
      const denied = new Error("This account does not have administrator access.");
      denied.code = "auth/admin-required";
      throw denied;
    }
    throw error;
  }
}

export async function getAdminDashboard() {
  return executeStoreFunction("/adminDashboard");
}

export async function listAdminOrders(maximum = 100) {
  return executeStoreFunction("/adminListOrders", { limit: maximum });
}

export async function listAdminProducts() {
  const [products, categoryRecords] = await Promise.all([
    getProducts(),
    listAdminModuleRecords("categories"),
  ]);
  const categories = [...new Set([
    ...products.map((product) => product.category),
    ...categoryRecords.filter((category) => category.active !== false).map((category) => category.name),
  ].filter(Boolean))];
  return { products, categories };
}

export function getAdminActionErrorMessage(error, fallback) {
  if (error?.code === "permission-denied" || error?.code === 403) {
    return "Appwrite permissions denied this change. Confirm this account has the admin label/role and the Appwrite Function is deployed.";
  }
  if (error?.code === "not-found" || error?.code === 404) {
    return "This record no longer exists or the Appwrite Function (store-api) is not deployed.";
  }
  if (error?.code === "failed-precondition") {
    return error?.message || "This status change is not allowed.";
  }
  if (error?.code === "unavailable") {
    return "The Appwrite service is unavailable. Check your Appwrite endpoint and function deployment.";
  }
  if (error?.code === "internal") {
    return `Action failed internally: ${error?.message || "Check Appwrite Function logs."}`;
  }
  return error?.message || fallback;
}

export async function updateAdminOrderStatus(orderId, status, options = {}) {
  const validStatuses = [
    "pending_confirmation", "pending", "confirmed", "preparing", "ready",
    "out_for_delivery", "delivered", "completed", "cancelled",
  ];
  if (!validStatuses.includes(status)) throw new Error("Choose a valid order status.");
  if (options.paymentStatus
    && !["due", "pending", "collected", "refunded", "failed"].includes(options.paymentStatus)) {
    throw new Error("Choose a valid payment status.");
  }
  if (status === "cancelled" && !options.cancellationReason?.trim()) {
    throw new Error("Enter a cancellation reason.");
  }

  const result = await executeStoreFunction("/adminUpdateOrderStatus", {
    orderId,
    status,
    ...(options.paymentStatus ? { paymentStatus: options.paymentStatus } : {}),
    ...(status === "cancelled" ? { cancellationReason: options.cancellationReason.trim() } : {}),
  });
  return result?.order;
}

export async function updateAdminOrderPayment(orderId, paymentStatus) {
  if (!["due", "pending", "collected", "refunded", "failed"].includes(paymentStatus)) {
    throw new Error("Choose a valid payment status.");
  }
  const result = await executeStoreFunction("/adminUpdateOrderStatus", { orderId, paymentStatus });
  return result?.order;
}

export async function saveAdminProduct(product) {
  const savedProduct = {
    ...product,
    ...(product.originalPrice ? { originalPrice: product.originalPrice } : {}),
  };
  if (!product.originalPrice) delete savedProduct.originalPrice;
  const result = await executeStoreFunction("/adminUpdateProduct", { product: savedProduct });
  return result?.product || savedProduct;
}

export async function deleteAdminProduct(productId) {
  try {
    await executeStoreFunction("/adminDeleteProduct", { productId });
  } catch (error) {
    if (error?.code !== "not-found") throw error;
    const tablesDB = getAppwriteTablesDB();
    if (defaultProducts.some((product) => product.id === productId)) {
      await tablesDB.updateRow({
        databaseId: appwriteConfig.databaseId,
        tableId: COLLECTIONS.catalogProducts,
        rowId: productId,
        data: { deleted: true },
      });
    } else {
      await tablesDB.deleteRow({
        databaseId: appwriteConfig.databaseId,
        tableId: COLLECTIONS.catalogProducts,
        rowId: productId,
      });
    }
  }
}

export async function savePersonalDiscount(discount) {
  const discountType = discount.discountType === "fixed" ? "fixed" : "percentage";
  const discountValue = Number(discount.discountValue ?? discount.percent);
  if (!discount.customerUid || !Number.isFinite(discountValue)
    || (discountType === "percentage" && (discountValue <= 0 || discountValue > 90))
    || (discountType === "fixed" && (discountValue <= 0 || discountValue > 10000000))) {
    throw new Error("Choose a customer and enter a valid discount.");
  }
  return executeStoreFunction("/adminSavePersonalDiscount", {
    discount: {
      customerUid: discount.customerUid,
      ...(discount.discountId ? { discountId: discount.discountId } : {}),
      discountType,
      discountValue,
      percent: discountType === "percentage" ? discountValue : 0,
      title: discount.title?.trim() || (discountType === "percentage"
        ? `${discountValue}% special discount`
        : `₹${discountValue} special discount`),
      description: discount.description?.trim() || "",
      minimumOrderAmount: Number(discount.minimumOrderAmount || 0),
      maximumDiscountAmount: Number(discount.maximumDiscountAmount || 0),
      startsAt: discount.startsAt || "",
      active: Boolean(discount.active),
      expiresAt: discount.expiresAt || "",
    },
  });
}

export async function deletePersonalDiscount(discountId) {
  await executeStoreFunction("/adminDeletePersonalDiscount", { discountId });
}

export async function getAdminOrderAudit(orderId) {
  const result = await executeStoreFunction("/adminGetOrderAudit", { orderId });
  return result?.history || [];
}

export async function grantAdminAccess(email) {
  return executeStoreFunction("/adminGrantAdminAccess", { email: email.trim() });
}

export async function rejectAdminRequest(uid) {
  return executeStoreFunction("/adminRejectAdminRequest", { uid });
}

export async function toggleCustomerStatus(uid, disabled) {
  return executeStoreFunction("/adminToggleCustomerStatus", { uid, disabled });
}

export async function listAdminModuleRecords(module) {
  const result = await executeStoreFunction("/adminManageModuleRecord", { operation: "list", module });
  return result?.records || [];
}

export async function saveAdminModuleRecord(module, recordKey, record) {
  const result = await executeStoreFunction("/adminManageModuleRecord", {
    operation: "save",
    module,
    recordKey,
    record,
  });
  return result?.record;
}

export async function deleteAdminModuleRecord(module, recordKey) {
  return executeStoreFunction("/adminManageModuleRecord", { operation: "delete", module, recordKey });
}

export async function broadcastAdminNotification({ title, message, imageUrl, clickLink }) {
  return executeStoreFunction("/adminBroadcastNotification", {
    title,
    message,
    ...(imageUrl ? { imageUrl } : {}),
    ...(clickLink ? { clickLink } : {}),
  });
}

export async function listAdminCustomers() {
  const tablesDB = getAppwriteTablesDB();
  const [customersResult, requestRes, discountRes] = await Promise.all([
    executeStoreFunction("/adminListCustomers", { limit: 100 }),
    tablesDB.listRows({
      databaseId: appwriteConfig.databaseId,
      tableId: COLLECTIONS.adminAccessRequests,
      queries: [Query.limit(100)],
    }).catch(() => ({ rows: [] })),
    tablesDB.listRows({
      databaseId: appwriteConfig.databaseId,
      tableId: COLLECTIONS.personalDiscounts,
      queries: [Query.limit(100)],
    }).catch(() => ({ rows: [] })),
  ]);

  return {
    customers: (customersResult?.customers || []).map((customer) => ({
      ...customer,
      createdAt: toIsoString(customer.createdAt),
    })),
    adminRequests: requestRes.rows.map((request) => ({
      uid: request.uid || request.$id,
      ...request,
    })),
    personalDiscounts: discountRes.rows.map((discount) => ({
      ...discount,
      id: discount.$id,
      discountId: discount.discountId || discount.$id,
    })),
  };
}
