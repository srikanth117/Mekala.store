import { useCallback, useEffect, useMemo, useState } from "react";
import AdminLayout from "../layouts/AdminLayout.jsx";
import AdminModules from "./AdminModules.jsx";
import { CategoryShareChart, RevenueAreaChart } from "../components/admin/AdminCharts.jsx";
import {
  CancelOrderModal,
  CsvImportModal,
  CustomerDetailsModal,
  OrderDetailsModal,
  PersonalDiscountModal,
  ProductEditorModal,
} from "../components/admin/AdminModals.jsx";
import {
  ALLOWED_ORDER_STATUSES,
  NEXT_PRIMARY_STATUS,
  ORDER_STATUSES,
  PAYMENT_STATUS_OPTIONS,
  exportCsv,
  formatDate,
  formatDateTime,
  formatPaymentLabel,
  formatStatusLabel,
  getStockState,
  printOrderInvoice,
  printPackingSlips,
  toDateObj,
  toIsoDateOnly,
} from "../components/admin/adminHelpers.js";
import { getOrderTitle } from "../components/OrderProgress.jsx";
import { describeCustomization } from "../utils/productCustomization.js";
import { useAdminAuth } from "../hooks/useAdminAuth.js";
import {
  deleteAdminProduct,
  deletePersonalDiscount,
  getAdminActionErrorMessage,
  getAdminDashboard,
  grantAdminAccess,
  listAdminCustomers,
  listAdminModuleRecords,
  listAdminOrders,
  listAdminProducts,
  rejectAdminRequest,
  saveAdminProduct,
  savePersonalDiscount,
  toggleCustomerStatus,
  updateAdminOrderPayment,
  updateAdminOrderStatus,
  verifyAdmin,
} from "../services/adminService.js";
import { signInAdmin, signOutAdmin } from "../services/adminAuthService.js";
import { formatPrice } from "../utils/formatPrice.js";

const sections = {
  "/admin": "overview",
  "/admin/orders": "orders",
  "/admin/products": "products",
  "/admin/customers": "customers",
  "/admin/inventory": "inventory",
  "/admin/categories": "categories",
  "/admin/discounts": "discounts",
  "/admin/shipping": "shipping",
  "/admin/reports": "reports",
  "/admin/notifications": "notifications",
  "/admin/settings": "settings",
};

const coreSections = new Set(["overview", "orders", "products", "customers"]);

function normalizeWhatsAppPhone(value) {
  let digits = String(value || "").replace(/\D/g, "");
  if (digits.startsWith("91") && digits.length === 12) digits = digits.slice(2);
  if (digits.length === 10) digits = `91${digits}`;
  return digits;
}

function KpiIcon({ kind }) {
  const icons = {
    rupee: <path d="M7 5h10M7 9.5h10M11 5c2.2 0 3.5 1.1 3.5 3S13.2 11 11 11H8l6.5 8" />,
    check: <path d="m5 12.5 4.2 4.2L19 7" />,
    trend: <path d="M4 18V6M4 18h16M8 14l3.5-3.5 2.5 2 4.5-5" />,
    tag: <><path d="M20 13 13 20 4 11V4h7l9 9Z" /><circle cx="8.5" cy="8.5" r="1" /></>,
    doc: <><rect x="5" y="3" width="14" height="18" rx="2" /><path d="M8.5 8h7M8.5 12h7M8.5 16h4" /></>,
    users: <><circle cx="9" cy="8" r="3" /><circle cx="17" cy="9" r="2" /><path d="M3.5 20c.7-4 2.8-6 5.5-6s4.8 2 5.5 6M15 14c3.2 0 5 1.7 5.5 5" /></>,
    box: <><path d="m12 3 8 4.5v9L12 21l-8-4.5v-9L12 3Z" /><path d="m4.5 7.8 7.5 4.3 7.5-4.3M12 12v9" /></>,
    alert: <><path d="M12 4 3.5 19h17L12 4Z" /><path d="M12 10v4M12 17h.01" /></>,
  };
  return <svg viewBox="0 0 24 24" aria-hidden="true">{icons[kind]}</svg>;
}

function KpiCard({ label, value, note, icon, tone = "maroon" }) {
  return (
    <article className="admin-kpi-card">
      <div className="admin-kpi-head">
        <p>{label}</p>
        <span className={`admin-kpi-icon is-${tone}`} aria-hidden="true">
          <KpiIcon kind={icon} />
        </span>
      </div>
      <strong>{value ?? "—"}</strong>
      <span>{note}</span>
    </article>
  );
}

function OrdersTable({
  orders,
  selectedIds = [],
  onToggleSelect,
  onToggleSelectAll,
  onStatusChange,
  onPaymentStatusChange,
  onInspectOrder,
  onPrintInvoice,
  updatingOrderId,
}) {
  if (!orders?.length) return <div className="admin-empty">No orders match the current filter.</div>;

  const allSelected = orders.length > 0 && orders.every((order) => selectedIds.includes(order.id));

  return (
    <div className="admin-table-wrap">
      <table className="admin-table admin-enterprise-table">
        <thead>
          <tr>
            {onToggleSelect && (
              <th className="admin-col-check">
                <input
                  type="checkbox"
                  aria-label="Select all visible orders"
                  checked={allSelected}
                  onChange={() => onToggleSelectAll?.(orders)}
                />
              </th>
            )}
            <th>ORDER</th>
            <th>CUSTOMER</th>
            <th>ITEMS</th>
            <th>TOTAL</th>
            <th>ORDER STATUS</th>
            <th>PAYMENT STATUS</th>
            <th>ACTIONS</th>
          </tr>
        </thead>
        <tbody>
          {orders.map((order) => {
            const status = order.status || "pending_confirmation";
            const paymentStatus = order.paymentStatus || "due";
            const nextStep = NEXT_PRIMARY_STATUS[status];
            const discountAmt = Number(order.discountAmount || order.discount || 0);
            const busy = updatingOrderId === order.id;

            return (
              <tr key={order.id} className={selectedIds.includes(order.id) ? "is-selected" : ""}>
                {onToggleSelect && (
                  <td className="admin-col-check">
                    <input
                      type="checkbox"
                      aria-label={`Select order ${order.id.slice(-8)}`}
                      checked={selectedIds.includes(order.id)}
                      onChange={() => onToggleSelect(order.id)}
                    />
                  </td>
                )}
                <td className="admin-order-cell">
                  <strong>#{String(order.id).slice(-8)}</strong>
                  <small className="admin-cell-subtitle">{formatDateTime(order.createdAt)}</small>
                  <small className="admin-cell-subtitle">
                    {order.fulfillment || "Pickup"} · {formatDate(order.deliveryDate)}
                  </small>
                </td>
                <td className="admin-customer-cell">
                  <strong>{order.customerName || order.name || order.email || "Customer"}</strong>
                  <small className="admin-cell-subtitle">{order.phone || order.phoneNumber || "—"}</small>
                  <small className="admin-cell-subtitle admin-truncate">{order.address || "Counter Pickup"}</small>
                </td>
                <td className="admin-order-items">
                  {order.items?.length ? (
                    order.items.map((item, index) => (
                      <span key={`${item.id || item.name}-${index}`}>
                        {item.name || "Product"} · {item.weight || item.kgs || "Pack"} × {item.quantity || 1}
                        {item.customization && ` · ${describeCustomization(item.customization)}`}
                      </span>
                    ))
                  ) : (
                    <span>{getOrderTitle(order)}</span>
                  )}
                </td>
                <td>
                  <strong>{formatPrice(order.total || 0)}</strong>
                  {discountAmt > 0 && <small className="admin-cell-subtitle">−{formatPrice(discountAmt)} disc</small>}
                </td>
                <td>
                  <div className="admin-status-stack">
                    <select
                      className="admin-select"
                      aria-label={`Status for order ${order.id}`}
                      value={status}
                      disabled={busy || ["completed", "cancelled"].includes(status)}
                      onChange={(event) => onStatusChange(order.id, event.target.value)}
                    >
                      {(ALLOWED_ORDER_STATUSES[status] || ["pending_confirmation", "confirmed", "cancelled"]).map((value) => (
                        <option key={value} value={value}>{formatStatusLabel(value)}</option>
                      ))}
                      {!ORDER_STATUSES.some(([value]) => value === status) && (
                        <option value={status}>{formatStatusLabel(status)}</option>
                      )}
                    </select>
                    <span className={`admin-pill is-${status}`}>{formatStatusLabel(status)}</span>
                  </div>
                </td>
                <td>
                  <div className="admin-status-stack">
                    <select
                      className="admin-select"
                      aria-label={`Payment status for order ${order.id}`}
                      value={paymentStatus}
                      disabled={busy}
                      onChange={(event) => onPaymentStatusChange(order.id, status, event.target.value)}
                    >
                      {PAYMENT_STATUS_OPTIONS.map(([val, label]) => (
                        <option key={val} value={val}>{label}</option>
                      ))}
                    </select>
                    <span className={`admin-pill is-pay-${paymentStatus}`}>{formatPaymentLabel(paymentStatus)}</span>
                  </div>
                </td>
                <td>
                  <div className="admin-action-col">
                    <button className="admin-small-button" type="button" onClick={() => onInspectOrder(order)}>
                      Details
                    </button>
                    <button className="admin-small-button" type="button" onClick={() => onPrintInvoice(order)}>
                      Invoice
                    </button>
                    {nextStep && (
                      <button
                        className="admin-small-button is-accent"
                        type="button"
                        disabled={busy}
                        onClick={() => onStatusChange(order.id, nextStep.status)}
                      >
                        {nextStep.label}
                      </button>
                    )}
                  </div>
                </td>
              </tr>
            );
          })}
        </tbody>
      </table>
    </div>
  );
}

function ProductsTable({
  products,
  inventoryRecords,
  selectedIds = [],
  onToggleSelect,
  onToggleSelectAll,
  onEdit,
  onDuplicate,
  onDelete,
  deletingProductId,
}) {
  if (!products?.length) return <div className="admin-empty">No products match the current filter.</div>;
  const allSelected = products.length > 0 && products.every((item) => selectedIds.includes(item.id));

  return (
    <div className="admin-table-wrap">
      <table className="admin-table admin-enterprise-table">
        <thead>
          <tr>
            <th className="admin-col-check">
              <input
                type="checkbox"
                aria-label="Select all products"
                checked={allSelected}
                onChange={() => onToggleSelectAll(products)}
              />
            </th>
            <th>PRODUCT</th>
            <th>CATEGORY</th>
            <th>PRICING</th>
            <th>STOCK</th>
            <th>STATUS</th>
            <th>ACTIONS</th>
          </tr>
        </thead>
        <tbody>
          {products.map((product) => {
            const stock = getStockState(product, inventoryRecords);
            const discountPct =
              Number(product.originalPrice) > Number(product.price) && Number(product.price) > 0
                ? Math.round((1 - Number(product.price) / Number(product.originalPrice)) * 100)
                : 0;

            return (
              <tr key={product.id} className={selectedIds.includes(product.id) ? "is-selected" : ""}>
                <td className="admin-col-check">
                  <input
                    type="checkbox"
                    aria-label={`Select ${product.name}`}
                    checked={selectedIds.includes(product.id)}
                    onChange={() => onToggleSelect(product.id)}
                  />
                </td>
                <td>
                  <div className="admin-product-cell">
                    <img src={product.image} alt="" />
                    <div>
                      <strong>{product.name}</strong>
                      <small className="admin-cell-subtitle">
                        {product.weight}{product.badge ? ` · ${product.badge}` : ""}
                      </small>
                    </div>
                  </div>
                </td>
                <td><strong>{product.category}</strong></td>
                <td>
                  <strong>{formatPrice(product.price)}</strong>
                  {product.originalPrice && (
                    <small className="admin-cell-subtitle">
                      <s>{formatPrice(product.originalPrice)}</s> · {discountPct}% off
                    </small>
                  )}
                </td>
                <td>
                  <span className={`admin-pill is-stock-${stock.state}`}>{stock.label}</span>
                </td>
                <td>
                  <span className="admin-pill is-active">Active</span>
                </td>
                <td>
                  <div className="admin-row-buttons">
                    <button className="admin-small-button" type="button" onClick={() => onEdit(product)}>Edit</button>
                    <button className="admin-small-button" type="button" onClick={() => onDuplicate(product)}>Copy</button>
                    <button
                      className="admin-small-button is-danger"
                      type="button"
                      disabled={deletingProductId === product.id}
                      onClick={() => onDelete(product)}
                    >
                      {deletingProductId === product.id ? "Deleting…" : "Delete"}
                    </button>
                  </div>
                </td>
              </tr>
            );
          })}
        </tbody>
      </table>
    </div>
  );
}

function CustomersTable({
  customers,
  selectedIds = [],
  onToggleSelect,
  onToggleSelectAll,
  onInspectCustomer,
  onAddDiscount,
  onToggleStatus,
  onSendReminder,
  togglingUid,
}) {
  if (!customers?.length) return <div className="admin-empty">No customer accounts match the current view.</div>;

  const allSelected = customers.every((customer) => selectedIds.includes(customer.uid));

  return (
    <div className="admin-table-wrap">
      <table className="admin-table admin-enterprise-table">
        <thead>
          <tr>
            <th className="admin-col-check">
              <input
                type="checkbox"
                aria-label="Select all visible customers"
                checked={allSelected}
                onChange={() => onToggleSelectAll?.(customers)}
              />
            </th>
            <th>CUSTOMER</th>
            <th>CONTACT</th>
            <th>JOINED</th>
            <th>ORDERS</th>
            <th>CUSTOMER BUSINESS</th>
            <th>PAYMENT SUMMARY</th>
            <th>REWARDS &amp; OFFERS</th>
            <th>STATUS</th>
            <th>ACTIONS</th>
          </tr>
        </thead>
        <tbody>
          {customers.map((customer) => (
            <tr key={customer.uid} className={selectedIds.includes(customer.uid) ? "is-selected" : ""}>
              <td className="admin-col-check">
                <input
                  type="checkbox"
                  aria-label={`Select customer ${customer.displayName || customer.email || customer.uid}`}
                  checked={selectedIds.includes(customer.uid)}
                  onChange={() => onToggleSelect?.(customer.uid)}
                />
              </td>
              <td>
                <strong>{customer.displayName || customer.email || "Customer"}</strong>
                <small className="admin-cell-subtitle">{customer.uid.slice(0, 12)}…</small>
              </td>
              <td>
                <span>{customer.phoneNumber || "—"}</span>
                {customer.email && <small className="admin-cell-subtitle">{customer.email}</small>}
              </td>
              <td>{formatDate(customer.createdAt)}</td>
              <td>
                <strong>{customer.totalOrders}</strong>
                <small className="admin-cell-subtitle">{customer.completedOrders || 0} completed</small>
              </td>
              <td><strong>{formatPrice(customer.totalSpending)}</strong></td>
              <td>
                <div className="admin-customer-payment">
                  <span>Paid<strong>{formatPrice(customer.paidTotal)}</strong></span>
                  <span>Due<strong>{formatPrice(customer.dueTotal)}</strong></span>
                  {customer.refundedTotal > 0 && (
                    <span>Refunded<strong>{formatPrice(customer.refundedTotal)}</strong></span>
                  )}
                </div>
              </td>
              <td>
                <strong>{customer.pendingReward || "—"}</strong>
                <small className="admin-cell-subtitle">
                  {(customer.personalDiscounts || []).length} personal offer(s)
                </small>
              </td>
              <td>
                <span className={`admin-pill ${customer.disabled ? "is-cancelled" : "is-active"}`}>
                  {customer.disabled ? "Disabled" : "Active"}
                </span>
              </td>
              <td>
                <div className="admin-row-buttons">
                  <button className="admin-small-button" type="button" onClick={() => onInspectCustomer(customer)}>
                    Profile
                  </button>
                  <button className="admin-small-button" type="button" onClick={() => onAddDiscount(customer)}>
                    + Discount
                  </button>
                  <button className="admin-small-button" type="button" onClick={() => onSendReminder(customer)}>
                    Reminder
                  </button>
                  <button
                    className={`admin-small-button${customer.disabled ? "" : " is-danger"}`}
                    type="button"
                    disabled={togglingUid === customer.uid}
                    onClick={() => onToggleStatus(customer)}
                  >
                    {togglingUid === customer.uid ? "Saving…" : customer.disabled ? "Enable" : "Disable"}
                  </button>
                </div>
              </td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

export default function AdminDashboard() {
  const { user, authReady } = useAdminAuth();

  const [currentUrl, setCurrentUrl] = useState(() => `${window.location.pathname}${window.location.search}`);
  const parsedUrl = useMemo(() => {
    const url = new URL(currentUrl, window.location.origin);
    return {
      pathname: url.pathname.replace(/\/+$/, "") || "/admin",
      searchParams: url.searchParams,
    };
  }, [currentUrl]);

  const section = sections[parsedUrl.pathname] || "overview";

  const [access, setAccess] = useState("checking");
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const [adminEmail, setAdminEmail] = useState("");
  const [adminPassword, setAdminPassword] = useState("");
  const [signingIn, setSigningIn] = useState(false);
  const [reloadKey, setReloadKey] = useState(0);

  // Shared live dataset across all admin pages
  const [dashboardData, setDashboardData] = useState(null);
  const [orders, setOrders] = useState([]);
  const [products, setProducts] = useState([]);
  const [categories, setCategories] = useState([]);
  const [customers, setCustomers] = useState([]);
  const [adminRequests, setAdminRequests] = useState([]);
  const [personalDiscounts, setPersonalDiscounts] = useState([]);
  const [inventoryRecords, setInventoryRecords] = useState([]);
  const [notificationRecords, setNotificationRecords] = useState([]);
  const [storeSettings, setStoreSettings] = useState({});

  // Interactive UI states
  const [chartPeriod, setChartPeriod] = useState("weekly");
  const [productDialog, setProductDialog] = useState(null);
  const [csvImportOpen, setCsvImportOpen] = useState(false);
  const [updatingOrderId, setUpdatingOrderId] = useState("");
  const [cancelOrderId, setCancelOrderId] = useState("");
  const [inspectingOrder, setInspectingOrder] = useState(null);
  const [inspectingCustomer, setInspectingCustomer] = useState(null);
  const [deletingProductId, setDeletingProductId] = useState("");
  const [discountDialog, setDiscountDialog] = useState(null);

  // Orders filters & selection
  const [orderSearch, setOrderSearch] = useState(() => parsedUrl.searchParams.get("search") || "");
  const [orderStatusFilter, setOrderStatusFilter] = useState(() => parsedUrl.searchParams.get("status") || "all");
  const [orderPaymentFilter, setOrderPaymentFilter] = useState("all");
  const [orderFromDate, setOrderFromDate] = useState("");
  const [orderToDate, setOrderToDate] = useState("");
  const [orderSort, setOrderSort] = useState("newest");
  const [selectedOrderIds, setSelectedOrderIds] = useState([]);

  // Products filters & selection
  const [productSearch, setProductSearch] = useState("");
  const [productCategoryFilter, setProductCategoryFilter] = useState("all");
  const [productStockFilter, setProductStockFilter] = useState("all");
  const [productSort, setProductSort] = useState("name_asc");
  const [selectedProductIds, setSelectedProductIds] = useState([]);

  // Customers filters
  const [customerSearch, setCustomerSearch] = useState("");
  const [customerStatusFilter, setCustomerStatusFilter] = useState("all");
  const [customerSort, setCustomerSort] = useState("newest");
  const [selectedCustomerUids, setSelectedCustomerUids] = useState([]);
  const [togglingCustomerUid, setTogglingCustomerUid] = useState("");
  const [customerReminder, setCustomerReminder] = useState({
    customerUid: "",
    name: "",
    phone: "",
    message: "Hi! This is a reminder from Mekala.Store. Please confirm your order or let us know if you need any help.",
  });

  useEffect(() => {
    function handlePopState() {
      setCurrentUrl(`${window.location.pathname}${window.location.search}`);
    }
    window.addEventListener("popstate", handlePopState);
    return () => window.removeEventListener("popstate", handlePopState);
  }, []);

  const navigate = useCallback((targetPath) => {
    const nextUrl = targetPath.startsWith("/admin") ? targetPath : "/admin";
    window.history.pushState({}, "", nextUrl);
    setCurrentUrl(nextUrl);

    const parsed = new URL(nextUrl, window.location.origin);
    const searchVal = parsed.searchParams.get("search") || "";
    const statusVal = parsed.searchParams.get("status") || "";
    const targetSec = sections[parsed.pathname.replace(/\/+$/, "") || "/admin"] || "overview";

    if (targetSec === "orders") {
      if (statusVal) setOrderStatusFilter(statusVal);
      if (searchVal) setOrderSearch(searchVal);
    } else if (targetSec === "products" && searchVal) {
      setProductSearch(searchVal);
    } else if (targetSec === "customers" && searchVal) {
      setCustomerSearch(searchVal);
    }
    window.scrollTo({ top: 0, behavior: "smooth" });
  }, []);

  useEffect(() => {
    let active = true;
    if (!authReady) {
      setAccess("checking");
      return () => { active = false; };
    }
    if (!user) {
      setError("");
      setAccess("signed-out");
      return () => { active = false; };
    }
    setError("");
    setAccess("checking");
    verifyAdmin()
      .then(() => { if (active) setAccess("allowed"); })
      .catch((verifyError) => {
        if (!active) return;
        setError(verifyError?.message || "Could not verify access.");
        setAccess(verifyError.code === "auth/admin-required" ? "denied" : "error");
      });
    return () => { active = false; };
  }, [authReady, user]);

  const loadAllWorkspaceData = useCallback(async () => {
    if (access !== "allowed") return;
    setLoading(true);
    setError("");
    try {
      const [
        dashRes,
        ordersRes,
        productsRes,
        customersRes,
        invRes,
        notifRes,
        settingsRes,
      ] = await Promise.all([
        getAdminDashboard(),
        listAdminOrders(200),
        listAdminProducts(),
        listAdminCustomers(),
        listAdminModuleRecords("inventory").catch(() => []),
        listAdminModuleRecords("notifications").catch(() => []),
        listAdminModuleRecords("settings").catch(() => []),
      ]);

      setDashboardData(dashRes);
      setOrders(ordersRes?.orders || []);
      setProducts(productsRes?.products || []);
      setCategories(productsRes?.categories || []);
      setCustomers(customersRes?.customers || []);
      setAdminRequests(customersRes?.adminRequests || []);
      setPersonalDiscounts(customersRes?.personalDiscounts || []);
      setInventoryRecords(invRes || []);
      setNotificationRecords(notifRes || []);
      const foundSettings = (settingsRes || []).find((r) => r.recordKey === "store-settings") || settingsRes?.[0] || {};
      setStoreSettings(foundSettings);
    } catch (loadError) {
      setError(loadError?.message || "Could not load dashboard data.");
    } finally {
      setLoading(false);
    }
  }, [access]);

  useEffect(() => {
    if (access === "allowed") {
      void loadAllWorkspaceData();
    }
  }, [access, reloadKey, loadAllWorkspaceData]);

  // Derived metrics matching reference Overview + enriched Customer stats
  const overviewAnalytics = useMemo(() => {
    const activeOrders = orders.filter((order) => order.status !== "cancelled");
    const deliveredOrders = orders.filter((order) => ["delivered", "completed"].includes(order.status));
    const pendingOrders = orders.filter((order) => ["pending_confirmation", "pending", "awaiting_confirmation"].includes(order.status || "pending_confirmation"));
    const processingOrders = orders.filter((order) => ["confirmed", "preparing", "ready"].includes(order.status));
    const shippedOrders = orders.filter((order) => order.status === "out_for_delivery");
    const cancelledOrders = orders.filter((order) => order.status === "cancelled" || order.paymentStatus === "refunded");

    const totalRevenue = activeOrders.reduce((sum, order) => sum + Number(order.total || 0), 0);
    const netSales = deliveredOrders.reduce((sum, order) => sum + Number(order.total || 0), 0);
    const totalDiscounts = activeOrders.reduce((sum, order) => sum + Number(order.discountAmount || order.discount || 0), 0);
    const aov = activeOrders.length ? totalRevenue / activeOrders.length : 0;

    const lowStockCount = inventoryRecords.filter(
      (item) => Number(item.availableStock) > 0 && Number(item.availableStock) <= Number(item.threshold ?? 5),
    ).length;
    const outOfStockCount = inventoryRecords.filter((item) => Number(item.availableStock) === 0).length;

    // Category performance from live orders
    const productCategoryById = new Map(products.map((product) => [product.id, product.category]));
    const categoryStats = new Map();
    activeOrders.forEach((order) => {
      (order.items || []).forEach((item) => {
        const category = item.category || productCategoryById.get(item.id) || "Other";
        const qty = Number(item.quantity || 1);
        const rev = Number(item.lineTotal ?? Number(item.price || 0) * qty);
        const prev = categoryStats.get(category) || { name: category, revenue: 0, units: 0 };
        prev.revenue += rev;
        prev.units += qty;
        categoryStats.set(category, prev);
      });
    });
    const bestCategories = [...categoryStats.values()].sort((a, b) => b.revenue - a.revenue);

    // Chart time-series grouping
    const buckets = new Map();
    activeOrders.forEach((order) => {
      const date = toDateObj(order.createdAt);
      if (!date) return;
      let key;
      let label;
      if (chartPeriod === "daily") {
        key = toIsoDateOnly(date);
        label = date.toLocaleDateString("en-IN", { day: "2-digit", month: "short" });
      } else if (chartPeriod === "weekly") {
        const d = new Date(date);
        const day = d.getDay();
        const diff = d.getDate() - day + (day === 0 ? -6 : 1);
        d.setDate(diff);
        key = toIsoDateOnly(d);
        label = `Wk ${d.toLocaleDateString("en-IN", { day: "2-digit", month: "short" })}`;
      } else if (chartPeriod === "monthly") {
        key = `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, "0")}`;
        label = date.toLocaleDateString("en-IN", { month: "short", year: "2-digit" });
      } else {
        key = String(date.getFullYear());
        label = key;
      }
      const prev = buckets.get(key) || { key, label, fullLabel: label, revenue: 0, orders: 0 };
      prev.revenue += Number(order.total || 0);
      prev.orders += 1;
      buckets.set(key, prev);
    });
    const chartPoints = [...buckets.values()].sort((a, b) => a.key.localeCompare(b.key));

    return {
      totalRevenue: Math.round(totalRevenue),
      netSales: Math.round(netSales),
      aov: Math.round(aov),
      totalDiscounts: Math.round(totalDiscounts),
      totalOrders: orders.length,
      awaitingAction: pendingOrders.length,
      pendingCount: pendingOrders.length,
      processingCount: processingOrders.length,
      shippedCount: shippedOrders.length,
      deliveredCount: deliveredOrders.length,
      cancelledCount: cancelledOrders.length,
      lowStockCount,
      outOfStockCount,
      inventoryAlerts: lowStockCount + outOfStockCount,
      bestCategories,
      chartPoints,
    };
  }, [orders, products, inventoryRecords, chartPeriod]);

  const enrichedCustomers = useMemo(() => {
    const ordersByUid = new Map();
    orders.forEach((order) => {
      if (!order.uid) return;
      const list = ordersByUid.get(order.uid) || [];
      list.push(order);
      ordersByUid.set(order.uid, list);
    });

    return customers.map((customer) => {
      const custOrders = ordersByUid.get(customer.uid) || [];
      const activeCustOrders = custOrders.filter((o) => o.status !== "cancelled");
      const totalSpending = customer.totalSpending ?? activeCustOrders.reduce((s, o) => s + Number(o.total || 0), 0);
      const paymentTotals = activeCustOrders.reduce((totals, order) => {
        const amount = Number(order.total || 0);
        const paymentStatus = order.paymentStatus || "due";
        if (paymentStatus === "collected") totals.paidTotal += amount;
        else if (paymentStatus === "refunded") totals.refundedTotal += amount;
        else totals.dueTotal += amount;
        return totals;
      }, { paidTotal: 0, dueTotal: 0, refundedTotal: 0 });
      const totalOrders = customer.totalOrders ?? custOrders.length;
      return {
        ...customer,
        totalOrders,
        totalSpending,
        ...paymentTotals,
        orders: custOrders,
        personalDiscounts: personalDiscounts.filter((d) => d.customerUid === customer.uid),
      };
    });
  }, [customers, orders, personalDiscounts]);

  const filteredOrders = useMemo(() => {
    const q = orderSearch.trim().toLowerCase();
    const list = orders.filter((order) => {
      const searchable = [
        order.id,
        getOrderTitle(order),
        order.customerName,
        order.name,
        order.phone,
        order.phoneNumber,
        order.email,
        order.address,
      ]
        .join(" ")
        .toLowerCase();
      const status = order.status || "pending_confirmation";
      const payment = order.paymentStatus || "due";
      const isoDate = toIsoDateOnly(order.createdAt);

      const matchesStatus =
        orderStatusFilter === "all"
          || (orderStatusFilter === "processing_group"
            ? ["confirmed", "preparing", "ready"].includes(status)
            : orderStatusFilter === "delivered_group"
              ? ["delivered", "completed"].includes(status)
              : status === orderStatusFilter);

      return (
        searchable.includes(q)
        && matchesStatus
        && (orderPaymentFilter === "all" || payment === orderPaymentFilter)
        && (!orderFromDate || (isoDate && isoDate >= orderFromDate))
        && (!orderToDate || (isoDate && isoDate <= orderToDate))
      );
    });

    return [...list].sort((a, b) => {
      if (orderSort === "oldest") return String(a.createdAt || "").localeCompare(String(b.createdAt || ""));
      if (orderSort === "highest") return Number(b.total || 0) - Number(a.total || 0);
      if (orderSort === "lowest") return Number(a.total || 0) - Number(b.total || 0);
      return String(b.createdAt || "").localeCompare(String(a.createdAt || ""));
    });
  }, [orders, orderSearch, orderStatusFilter, orderPaymentFilter, orderFromDate, orderToDate, orderSort]);

  const filteredProducts = useMemo(() => {
    const q = productSearch.trim().toLowerCase();
    const list = products.filter((product) => {
      const stock = getStockState(product, inventoryRecords);
      const matchesText = `${product.name || ""} ${product.category || ""} ${product.weight || ""} ${product.id || ""} ${stock.sku}`
        .toLowerCase()
        .includes(q);
      const matchesCat = productCategoryFilter === "all" || product.category === productCategoryFilter;
      const matchesStock = productStockFilter === "all" || stock.state === productStockFilter;
      return matchesText && matchesCat && matchesStock;
    });

    return [...list].sort((a, b) => {
      if (productSort === "name_desc") return (b.name || "").localeCompare(a.name || "");
      if (productSort === "price_asc") return Number(a.price || 0) - Number(b.price || 0);
      if (productSort === "price_desc") return Number(b.price || 0) - Number(a.price || 0);
      return (a.name || "").localeCompare(b.name || "");
    });
  }, [products, inventoryRecords, productSearch, productCategoryFilter, productStockFilter, productSort]);

  const filteredCustomers = useMemo(() => {
    const q = customerSearch.trim().toLowerCase();
    const list = enrichedCustomers.filter((customer) => {
      const searchable = `${customer.displayName || ""} ${customer.email || ""} ${customer.phoneNumber || ""} ${customer.uid || ""}`.toLowerCase();
      const matchesStatus =
        customerStatusFilter === "all"
        || (customerStatusFilter === "disabled" && customer.disabled)
        || (customerStatusFilter === "active" && !customer.disabled);
      return searchable.includes(q) && matchesStatus;
    });

    return [...list].sort((a, b) => {
      if (customerSort === "spending") return Number(b.totalSpending || 0) - Number(a.totalSpending || 0);
      if (customerSort === "orders") return Number(b.totalOrders || 0) - Number(a.totalOrders || 0);
      if (customerSort === "name") return (a.displayName || a.email || "").localeCompare(b.displayName || b.email || "");
      return String(b.createdAt || "").localeCompare(String(a.createdAt || ""));
    });
  }, [enrichedCustomers, customerSearch, customerStatusFilter, customerSort]);

  const unreadNotificationsCount = useMemo(() => {
    const readIds = new Set(notificationRecords.filter((r) => r.read).map((r) => r.entityId));
    return orders.slice(0, 50).filter((order) => !readIds.has(order.orderId || order.id)).length;
  }, [orders, notificationRecords]);

  // Mutation handlers
  async function applyOrderStatusChange(orderId, status, cancellationReason = "") {
    setUpdatingOrderId(orderId);
    setError("");
    setNotice("");
    try {
      const updatedOrder = await updateAdminOrderStatus(orderId, status, {
        ...(status === "cancelled" ? { cancellationReason } : {}),
      });
      setOrders((curr) =>
        curr.map((order) =>
          order.id === orderId
            ? { ...order, ...updatedOrder, ...(cancellationReason ? { cancellationReason } : {}) }
            : order,
        ),
      );
      setInspectingOrder((curr) =>
        curr?.id === orderId ? { ...curr, ...updatedOrder, ...(cancellationReason ? { cancellationReason } : {}) } : curr,
      );
      setNotice(`Order #${String(orderId).slice(-8)} updated to ${formatStatusLabel(status)}.`);
    } catch (updateError) {
      setError(getAdminActionErrorMessage(updateError, "Could not update the order."));
    } finally {
      setUpdatingOrderId("");
    }
  }

  function handleOrderStatusChange(orderId, status) {
    if (status === "cancelled") {
      setCancelOrderId(orderId);
      return;
    }
    void applyOrderStatusChange(orderId, status);
  }

  async function handlePaymentStatusChange(orderId, _orderStatus, paymentStatus) {
    setUpdatingOrderId(orderId);
    setError("");
    setNotice("");
    try {
      const updatedOrder = await updateAdminOrderPayment(orderId, paymentStatus);
      setOrders((curr) =>
        curr.map((order) =>
          order.id === orderId ? { ...order, paymentStatus: updatedOrder?.paymentStatus || paymentStatus } : order,
        ),
      );
      setInspectingOrder((curr) =>
        curr?.id === orderId ? { ...curr, paymentStatus: updatedOrder?.paymentStatus || paymentStatus } : curr,
      );
      setNotice(`Payment marked as ${formatPaymentLabel(paymentStatus)}.`);
    } catch (updateError) {
      setError(getAdminActionErrorMessage(updateError, "Could not update payment status."));
    } finally {
      setUpdatingOrderId("");
    }
  }

  async function handleBulkConfirmOrders() {
    const confirmable = orders.filter(
      (order) => selectedOrderIds.includes(order.id) && ["pending_confirmation", "pending", "awaiting_confirmation"].includes(order.status || "pending_confirmation"),
    );
    if (!confirmable.length) {
      setError("None of the selected orders are in Pending Confirmation state.");
      return;
    }
    setError("");
    setNotice("");
    for (const order of confirmable) {
      await applyOrderStatusChange(order.id, "confirmed");
    }
    setSelectedOrderIds([]);
  }

  async function handleSaveProduct(product) {
    setError("");
    const savedProduct = await saveAdminProduct(product);
    setProducts((curr) => {
      const exists = curr.some((item) => item.id === savedProduct.id);
      return exists ? curr.map((item) => (item.id === savedProduct.id ? savedProduct : item)) : [...curr, savedProduct];
    });
    setProductDialog(null);
    setNotice(`${savedProduct.name} ${productDialog?.mode === "edit" ? "updated" : "added"}.`);
  }

  async function handleImportProductsCsv(rows) {
    for (const item of rows) {
      const saved = await saveAdminProduct(item);
      setProducts((curr) => {
        const exists = curr.some((p) => p.id === saved.id);
        return exists ? curr.map((p) => (p.id === saved.id ? saved : p)) : [...curr, saved];
      });
    }
    setCsvImportOpen(false);
    setNotice(`Imported ${rows.length} product(s) into catalog.`);
  }

  async function handleDeleteProduct(product) {
    if (!window.confirm(`Delete ${product.name} from the store catalog?`)) return;
    setDeletingProductId(product.id);
    setError("");
    setNotice("");
    try {
      await deleteAdminProduct(product.id);
      setProducts((curr) => curr.filter((item) => item.id !== product.id));
      setSelectedProductIds((curr) => curr.filter((id) => id !== product.id));
      setNotice(`${product.name} deleted.`);
    } catch (deleteError) {
      setError(getAdminActionErrorMessage(deleteError, "Could not delete the product."));
    } finally {
      setDeletingProductId("");
    }
  }

  async function handleBulkDeleteProducts() {
    if (!selectedProductIds.length) return;
    if (!window.confirm(`Delete ${selectedProductIds.length} selected product(s) from the catalog?`)) return;
    setError("");
    for (const id of selectedProductIds) {
      try {
        await deleteAdminProduct(id);
      } catch (err) {
        setError(getAdminActionErrorMessage(err, "Could not delete some selected products."));
      }
    }
    setProducts((curr) => curr.filter((item) => !selectedProductIds.includes(item.id)));
    setSelectedProductIds([]);
    setNotice("Selected products deleted.");
  }

  async function handleSavePersonalDiscount(discount) {
    setError("");
    const saved = await savePersonalDiscount(discount);
    setPersonalDiscounts((curr) => {
      const exists = curr.some((item) => item.discountId === saved.discountId);
      return exists ? curr.map((item) => (item.discountId === saved.discountId ? { ...item, ...saved } : item)) : [...curr, saved];
    });
    setDiscountDialog(null);
    setNotice(`Personal discount saved for ${saved.title}.`);
  }

  async function handleDeletePersonalDiscount(discount) {
    if (!window.confirm(`Remove the personal discount "${discount.title || "offer"}"?`)) return;
    setError("");
    setNotice("");
    try {
      await deletePersonalDiscount(discount.discountId);
      setPersonalDiscounts((curr) =>
        curr.map((item) =>
          item.discountId === discount.discountId
            ? { ...item, deleted: true, active: false, status: item.consumedByOrderId ? "used" : "inactive" }
            : item,
        ),
      );
      setNotice("Personal discount removed.");
    } catch (deleteError) {
      setError(getAdminActionErrorMessage(deleteError, "Could not remove the personal discount."));
    }
  }

  async function handleGrantAdmin(email, requestUid = "") {
    if (!email.trim()) return;
    setError("");
    setNotice("");
    const result = await grantAdminAccess(email);
    setAdminRequests((curr) =>
      curr.map((req) => (req.uid === result.uid || req.email === result.email ? { ...req, status: "approved" } : req)),
    );
    setCustomers((curr) => curr.filter((c) => c.uid !== result.uid));
    setNotice(`Admin access granted to ${result.email}${requestUid ? "" : "."}`);
  }

  async function handleRejectRequest(request) {
    setError("");
    setNotice("");
    await rejectAdminRequest(request.uid);
    setAdminRequests((curr) => curr.map((item) => (item.uid === request.uid ? { ...item, status: "rejected" } : item)));
    setNotice(`Rejected admin request for ${request.email}.`);
  }

  async function handleToggleCustomerStatus(customer) {
    const nextDisabled = !customer.disabled;
    setTogglingCustomerUid(customer.uid);
    setError("");
    setNotice("");
    try {
      await toggleCustomerStatus(customer.uid, nextDisabled);
      setCustomers((curr) => curr.map((item) => (item.uid === customer.uid ? { ...item, disabled: nextDisabled } : item)));
      setNotice(`${customer.displayName || customer.email || "Customer"} ${nextDisabled ? "disabled" : "enabled"}.`);
    } catch (toggleError) {
      setError(getAdminActionErrorMessage(toggleError, "Could not update account status."));
    } finally {
      setTogglingCustomerUid("");
    }
  }

  function selectCustomerReminder(customerUid) {
    const customer = enrichedCustomers.find((item) => item.uid === customerUid);
    setCustomerReminder((current) => ({
      ...current,
      customerUid,
      name: customer?.displayName || customer?.email || "",
      phone: customer?.phoneNumber || "",
    }));
  }

  function selectCustomerReminderFromRow(customer) {
    setCustomerReminder((current) => ({
      ...current,
      customerUid: customer.uid,
      name: customer.displayName || customer.email || "",
      phone: customer.phoneNumber || "",
    }));
    document.getElementById("customer-reminder")?.scrollIntoView({ behavior: "smooth", block: "start" });
  }

  function buildCustomerReminderMessage() {
    const name = customerReminder.name.trim();
    return name
      ? `Hi ${name}! ${customerReminder.message.trim()}`
      : customerReminder.message.trim();
  }

  function sendCustomerWhatsAppReminder(event) {
    event.preventDefault();
    const phone = normalizeWhatsAppPhone(customerReminder.phone);
    if (phone.length < 10) {
      setError("Select a customer with a valid phone number.");
      return;
    }
    window.open(`https://wa.me/${phone}?text=${encodeURIComponent(buildCustomerReminderMessage())}`, "_blank", "noopener,noreferrer");
    setError("");
    setNotice("WhatsApp opened with the customer reminder ready to send.");
  }

  async function sendCustomerChromeReminder() {
    if (typeof window === "undefined" || !("Notification" in window)) {
      setNotice(`Chrome notification preview: ${buildCustomerReminderMessage()}`);
      return;
    }
    let permission = Notification.permission;
    if (permission === "default") permission = await Notification.requestPermission();
    if (permission !== "granted") {
      setNotice("Chrome notifications are blocked. Enable notifications for this site and try again.");
      return;
    }
    new Notification(`Reminder for ${customerReminder.name || "Customer"}`, {
      body: buildCustomerReminderMessage(),
      icon: "/mekala-logo.png",
    });
    setError("");
    setNotice("Chrome reminder notification shown in this browser.");
  }

  function exportFilteredOrdersCsv() {
    exportCsv(`mekala-orders-${new Date().toISOString().slice(0, 10)}.csv`, [
      ["Order ID", "Customer", "Phone", "Date", "Delivery Date", "Fulfillment", "Address", "Items", "Total", "Status", "Payment"],
      ...filteredOrders.map((order) => [
        order.id,
        order.customerName || order.name || "",
        order.phone || order.phoneNumber || "",
        formatDate(order.createdAt),
        formatDate(order.deliveryDate),
        order.fulfillment || "Pickup",
        order.address || "",
        (order.items || []).map((item) => `${item.name} ${item.weight || ""} x${item.quantity || 1}${item.customization ? ` (${describeCustomization(item.customization)})` : ""}`).join("; "),
        order.total || 0,
        order.status || "pending_confirmation",
        order.paymentStatus || "due",
      ]),
    ]);
  }

  function exportProductsCsv(subset = filteredProducts) {
    exportCsv(`mekala-products-${new Date().toISOString().slice(0, 10)}.csv`, [
      ["ID", "Name", "Category", "Weight", "Price", "Original Price", "Badge", "Image", "Description"],
      ...subset.map((p) => [
        p.id,
        p.name,
        p.category,
        p.weight,
        p.price,
        p.originalPrice || "",
        p.badge || "",
        p.image || "",
        p.description || "",
      ]),
    ]);
  }

  function exportCustomersCsv() {
    exportCsv(`mekala-customers-${new Date().toISOString().slice(0, 10)}.csv`, [
      ["UID", "Name", "Email", "Phone", "Joined", "Orders", "Completed", "Total Spending", "Status"],
      ...filteredCustomers.map((c) => [
        c.uid,
        c.displayName || "",
        c.email || "",
        c.phoneNumber || "",
        formatDate(c.createdAt),
        c.totalOrders,
        c.completedOrders || 0,
        c.totalSpending,
        c.disabled ? "Disabled" : "Active",
      ]),
    ]);
  }

  // Auth gate screens
  if (access === "checking") {
    return (
      <main className="admin-auth-screen" role="status">
        <span className="admin-spinner" />
        Checking administrator access…
      </main>
    );
  }

  if (access === "signed-out") {
    return (
      <main className="admin-auth-screen">
        <form
          className="admin-auth-card"
          onSubmit={async (event) => {
            event.preventDefault();
            setSigningIn(true);
            setError("");
            try {
              await signInAdmin({ email: adminEmail, password: adminPassword });
              setSigningIn(false);
            } catch (signInError) {
              setError(signInError?.message || "Could not sign in.");
              setSigningIn(false);
            }
          }}
        >
          <p className="admin-eyebrow">SECURE STAFF ACCESS</p>
          <h1>Admin Sign In</h1>
          <label htmlFor="admin-email">Work email</label>
          <input id="admin-email" type="email" autoComplete="username" value={adminEmail} onChange={(event) => setAdminEmail(event.target.value)} required />
          <label htmlFor="admin-password">Password</label>
          <input id="admin-password" type="password" autoComplete="current-password" value={adminPassword} onChange={(event) => setAdminPassword(event.target.value)} required />
          {error && <p className="admin-error" role="alert">{error}</p>}
          <button className="admin-primary-button" type="submit" disabled={signingIn}>{signingIn ? "Signing in…" : "Sign in"}</button>
          <a href="/admin/register">Request admin access</a>
        </form>
      </main>
    );
  }

  if (access === "denied") {
    return (
      <main className="admin-auth-screen">
        <div className="admin-auth-card">
          <p className="admin-eyebrow">ACCESS DENIED</p>
          <h1>Administrator access required</h1>
          <p>This signed-in account does not have permission to view store management tools.</p>
          <button className="admin-secondary-button" type="button" onClick={() => signOutAdmin()}>Sign out</button>
        </div>
      </main>
    );
  }

  if (access === "error") {
    return (
      <main className="admin-auth-screen">
        <div className="admin-auth-card">
          <p className="admin-eyebrow">VERIFICATION FAILED</p>
          <h1>Could not verify access</h1>
          <p>{error}</p>
          <button className="admin-secondary-button" type="button" onClick={() => signOutAdmin()}>Sign out</button>
        </div>
      </main>
    );
  }

  const heading = {
    overview: ["Dashboard Overview", "Real-time store performance, revenue analytics, and operational alerts."],
    orders: ["Order Management", "Process orders, manage fulfillment statuses, payments, refunds, and invoices."],
    products: ["Product Management", "Manage catalog cuts, SKUs, pricing, variants, images, and CSV import/export."],
    customers: ["Customer Management", "Browse profiles, spending, order histories, and customer-specific discounts."],
  }[section];

  return (
    <AdminLayout
      currentPath={parsedUrl.pathname}
      onNavigate={navigate}
      badges={{
        pendingOrders: overviewAnalytics.awaitingAction,
        unreadNotifications: unreadNotificationsCount,
        inventoryAlerts: overviewAnalytics.inventoryAlerts,
      }}
      quickData={{ orders, products, customers }}
    >
      {!coreSections.has(section) ? (
        <AdminModules
          module={section}
          onNavigate={navigate}
          sharedOrders={orders}
          sharedProducts={products}
          sharedCustomers={enrichedCustomers}
          sharedPersonalDiscounts={personalDiscounts}
          sharedAdminRequests={adminRequests}
          sharedInventory={inventoryRecords}
          sharedSettings={storeSettings}
          onOpenPersonalDiscountModal={(discount, customerUid = "") =>
            setDiscountDialog({ mode: discount ? "edit" : "add", discount, customerUid })
          }
          onSavePersonalDiscount={handleSavePersonalDiscount}
          onDeletePersonalDiscount={handleDeletePersonalDiscount}
          onApproveAdmin={handleGrantAdmin}
          onRejectAdmin={handleRejectRequest}
          onGrantAdmin={handleGrantAdmin}
          onRefreshShared={() => setReloadKey((v) => v + 1)}
          onOrdersUpdated={(updater) => setOrders(updater)}
        />
      ) : (
        <>
          <div className="admin-page-heading">
            <div>
              <p className="admin-eyebrow">MEKALA.STORE ENTERPRISE</p>
              <h1>{heading[0]}</h1>
              <p>{heading[1]}</p>
            </div>
            <button
              className={`admin-refresh-button${loading ? " is-spinning" : ""}`}
              onClick={() => setReloadKey((value) => value + 1)}
              type="button"
              aria-label="Refresh data"
            >
              <svg viewBox="0 0 24 24" aria-hidden="true">
                <path d="M20 11a8 8 0 1 0-2.34 5.66M20 4v7h-7" />
              </svg>
              <span>Refresh Data</span>
            </button>
          </div>

          {error && <p className="admin-error" role="alert">{error}</p>}
          {notice && <p className="admin-success" role="status">{notice}</p>}
          {loading && !dashboardData && (
            <div className="admin-loading">
              <span className="admin-spinner" />
              Loading store workspace…
            </div>
          )}

          {/* OVERVIEW */}
          {section === "overview" && (dashboardData || orders.length > 0 || products.length > 0) && (
            <>
              <div className="admin-kpi-grid">
                <KpiCard
                  label="Total Revenue"
                  value={formatPrice(overviewAnalytics.totalRevenue)}
                  note={`${overviewAnalytics.totalOrders} orders tracked`}
                  icon="rupee"
                  tone="maroon"
                />
                <KpiCard
                  label="Net Sales"
                  value={formatPrice(overviewAnalytics.netSales)}
                  note="Delivered & completed orders"
                  icon="check"
                  tone="green"
                />
                <KpiCard
                  label="Average Order Value"
                  value={formatPrice(overviewAnalytics.aov)}
                  note="Active non-cancelled orders"
                  icon="trend"
                  tone="blue"
                />
                <KpiCard
                  label="Total Discounts"
                  value={formatPrice(overviewAnalytics.totalDiscounts)}
                  note="Rewards, coupons & personal offers"
                  icon="tag"
                  tone="amber"
                />
                <KpiCard
                  label="Total Orders"
                  value={overviewAnalytics.totalOrders}
                  note={`${overviewAnalytics.awaitingAction} awaiting action`}
                  icon="doc"
                  tone="maroon"
                />
                <KpiCard
                  label="Total Customers"
                  value={customers.length}
                  note="Registered customer accounts"
                  icon="users"
                  tone="blue"
                />
                <KpiCard
                  label="Total Products"
                  value={products.length}
                  note={`${products.length} active in catalog`}
                  icon="box"
                  tone="green"
                />
                <KpiCard
                  label="Inventory Alerts"
                  value={overviewAnalytics.inventoryAlerts}
                  note={`${overviewAnalytics.lowStockCount} low · ${overviewAnalytics.outOfStockCount} out of stock`}
                  icon="alert"
                  tone="amber"
                />
              </div>

              <div className="admin-status-strip">
                <button type="button" className="admin-status-tile" onClick={() => navigate("/admin/orders?status=pending_confirmation")}>
                  <span>Pending Orders</span>
                  <strong className="is-amber">{overviewAnalytics.pendingCount}</strong>
                </button>
                <button type="button" className="admin-status-tile" onClick={() => navigate("/admin/orders?status=processing_group")}>
                  <span>Processing Orders</span>
                  <strong>{overviewAnalytics.processingCount}</strong>
                </button>
                <button type="button" className="admin-status-tile" onClick={() => navigate("/admin/orders?status=out_for_delivery")}>
                  <span>Shipped Orders</span>
                  <strong className="is-blue">{overviewAnalytics.shippedCount}</strong>
                </button>
                <button type="button" className="admin-status-tile" onClick={() => navigate("/admin/orders?status=delivered_group")}>
                  <span>Delivered Orders</span>
                  <strong className="is-green">{overviewAnalytics.deliveredCount}</strong>
                </button>
                <button type="button" className="admin-status-tile" onClick={() => navigate("/admin/orders?status=cancelled")}>
                  <span>Cancelled / Returned</span>
                  <strong className="is-red">{overviewAnalytics.cancelledCount}</strong>
                </button>
                <button type="button" className="admin-status-tile" onClick={() => navigate("/admin/inventory")}>
                  <span>Out of Stock</span>
                  <strong className="is-red">{overviewAnalytics.outOfStockCount}</strong>
                </button>
              </div>

              <div className="admin-overview-analytics">
                <section className="admin-panel">
                  <div className="admin-panel-heading">
                    <div>
                      <h2>Revenue &amp; Sales Overview</h2>
                      <p>Gross order value excluding cancelled and refunded orders.</p>
                    </div>
                  </div>
                  <div className="admin-chart-controls">
                    <div className="admin-segmented">
                      {[
                        ["daily", "Daily"],
                        ["weekly", "Weekly"],
                        ["monthly", "Monthly"],
                        ["yearly", "Yearly"],
                      ].map(([key, label]) => (
                        <button
                          key={key}
                          type="button"
                          className={chartPeriod === key ? "is-active" : ""}
                          onClick={() => setChartPeriod(key)}
                        >
                          {label}
                        </button>
                      ))}
                    </div>
                  </div>
                  <div className="admin-chart-body">
                    <RevenueAreaChart points={overviewAnalytics.chartPoints} height={220} />
                  </div>
                </section>

                <section className="admin-panel">
                  <div className="admin-panel-heading">
                    <div>
                      <h2>Best-Performing Categories</h2>
                      <p>Revenue share by category from live orders.</p>
                    </div>
                    <button className="admin-secondary-button" type="button" onClick={() => navigate("/admin/categories")}>
                      Categories
                    </button>
                  </div>
                  <div className="admin-category-share-body">
                    <CategoryShareChart categories={overviewAnalytics.bestCategories} />
                  </div>
                </section>
              </div>

              <section className="admin-panel">
                <div className="admin-panel-heading">
                  <div>
                    <h2>Recent Orders Queue</h2>
                    <p>Confirm, advance fulfillment, or print invoices directly from live orders.</p>
                  </div>
                  <button className="admin-secondary-button" type="button" onClick={() => navigate("/admin/orders")}>
                    View All ({orders.length}) →
                  </button>
                </div>
                <OrdersTable
                  orders={orders.slice(0, 8)}
                  onStatusChange={handleOrderStatusChange}
                  onPaymentStatusChange={handlePaymentStatusChange}
                  onInspectOrder={setInspectingOrder}
                  onPrintInvoice={(order) => printOrderInvoice(order, storeSettings)}
                  updatingOrderId={updatingOrderId}
                />
              </section>
            </>
          )}

          {/* ORDERS */}
          {section === "orders" && (
            <section className="admin-panel">
              <div className="admin-panel-heading">
                <div>
                  <h2>Orders Management ({filteredOrders.length})</h2>
                  <p>Process fulfillment, track couriers, verify payments, cancel/refund orders, and print PDF invoices.</p>
                </div>
                <div className="admin-row-buttons">
                  <button className="admin-secondary-button" type="button" onClick={() => printPackingSlips(filteredOrders)}>
                    Print Slips
                  </button>
                  <button className="admin-secondary-button" type="button" onClick={exportFilteredOrdersCsv}>
                    ↓ Export CSV
                  </button>
                </div>
              </div>

              <div className="admin-table-toolbar">
                <input
                  aria-label="Search orders"
                  className="admin-search"
                  placeholder="Search order ID, customer, phone, tracking..."
                  value={orderSearch}
                  onChange={(event) => setOrderSearch(event.target.value)}
                />
                <select className="admin-filter" aria-label="Filter orders by status" value={orderStatusFilter} onChange={(event) => setOrderStatusFilter(event.target.value)}>
                  <option value="all">All order statuses</option>
                  {ORDER_STATUSES.map(([value, label]) => (
                    <option key={value} value={value}>{label}</option>
                  ))}
                </select>
                <select className="admin-filter" aria-label="Filter orders by payment" value={orderPaymentFilter} onChange={(event) => setOrderPaymentFilter(event.target.value)}>
                  <option value="all">All payments</option>
                  {PAYMENT_STATUS_OPTIONS.map(([val, label]) => (
                    <option key={val} value={val}>{label}</option>
                  ))}
                </select>
                <input className="admin-filter admin-date-filter" type="date" aria-label="From date" value={orderFromDate} onChange={(event) => setOrderFromDate(event.target.value)} />
                <input className="admin-filter admin-date-filter" type="date" aria-label="To date" value={orderToDate} onChange={(event) => setOrderToDate(event.target.value)} />
                <select className="admin-filter" aria-label="Sort orders" value={orderSort} onChange={(event) => setOrderSort(event.target.value)}>
                  <option value="newest">Newest first</option>
                  <option value="oldest">Oldest first</option>
                  <option value="highest">Highest total</option>
                  <option value="lowest">Lowest total</option>
                </select>
                {(orderSearch || orderStatusFilter !== "all" || orderPaymentFilter !== "all" || orderFromDate || orderToDate) && (
                  <button
                    className="admin-secondary-button"
                    type="button"
                    onClick={() => {
                      setOrderSearch("");
                      setOrderStatusFilter("all");
                      setOrderPaymentFilter("all");
                      setOrderFromDate("");
                      setOrderToDate("");
                    }}
                  >
                    Clear
                  </button>
                )}
              </div>

              {selectedOrderIds.length > 0 && (
                <div className="admin-bulk-bar">
                  <span><strong>{selectedOrderIds.length}</strong> order(s) selected</span>
                  <div className="admin-row-buttons">
                    <button className="admin-primary-button" type="button" onClick={() => void handleBulkConfirmOrders()}>
                      Confirm Pending
                    </button>
                    <button
                      className="admin-secondary-button"
                      type="button"
                      onClick={() => printPackingSlips(orders.filter((o) => selectedOrderIds.includes(o.id)))}
                    >
                      Print Selected Slips
                    </button>
                    <button className="admin-small-button" type="button" onClick={() => setSelectedOrderIds([])}>
                      Deselect
                    </button>
                  </div>
                </div>
              )}

              <OrdersTable
                orders={filteredOrders}
                selectedIds={selectedOrderIds}
                onToggleSelect={(id) =>
                  setSelectedOrderIds((curr) => (curr.includes(id) ? curr.filter((x) => x !== id) : [...curr, id]))
                }
                onToggleSelectAll={(visible) => {
                  const visibleIds = visible.map((o) => o.id);
                  const allChecked = visibleIds.every((id) => selectedOrderIds.includes(id));
                  setSelectedOrderIds(allChecked ? [] : visibleIds);
                }}
                onStatusChange={handleOrderStatusChange}
                onPaymentStatusChange={handlePaymentStatusChange}
                onInspectOrder={setInspectingOrder}
                onPrintInvoice={(order) => printOrderInvoice(order, storeSettings)}
                updatingOrderId={updatingOrderId}
              />
            </section>
          )}

          {/* PRODUCTS */}
          {section === "products" && (
            <section className="admin-panel">
              <div className="admin-panel-heading">
                <div>
                  <h2>Product Catalog ({filteredProducts.length})</h2>
                  <p>Manage cuts, SKUs, pricing, discounts, variants, images, and visibility.</p>
                </div>
                <div className="admin-row-buttons">
                  <button className="admin-secondary-button" type="button" onClick={() => setCsvImportOpen(true)}>
                    ↑ Import CSV
                  </button>
                  <button className="admin-secondary-button" type="button" onClick={() => exportProductsCsv()}>
                    ↓ Export CSV
                  </button>
                  <button className="admin-primary-button" type="button" onClick={() => setProductDialog({ mode: "add" })}>
                    + Add Product
                  </button>
                </div>
              </div>

              <div className="admin-table-toolbar">
                <input
                  aria-label="Search products"
                  className="admin-search"
                  placeholder="Search product name, SKU, category..."
                  value={productSearch}
                  onChange={(event) => setProductSearch(event.target.value)}
                />
                <select className="admin-filter" aria-label="Filter by category" value={productCategoryFilter} onChange={(event) => setProductCategoryFilter(event.target.value)}>
                  <option value="all">All categories</option>
                  {[...new Set(["Goat", "Sheep", "Mutton", ...categories])].map((cat) => (
                    <option key={cat} value={cat}>{cat}</option>
                  ))}
                </select>
                <select className="admin-filter" aria-label="Filter by stock state" value={productStockFilter} onChange={(event) => setProductStockFilter(event.target.value)}>
                  <option value="all">All stock</option>
                  <option value="in_stock">In stock</option>
                  <option value="low_stock">Low stock</option>
                  <option value="out_of_stock">Out of stock</option>
                  <option value="untracked">Untracked</option>
                </select>
                <select className="admin-filter" aria-label="Sort products" value={productSort} onChange={(event) => setProductSort(event.target.value)}>
                  <option value="name_asc">Sort: Name A–Z</option>
                  <option value="name_desc">Sort: Name Z–A</option>
                  <option value="price_asc">Price: Low to High</option>
                  <option value="price_desc">Price: High to Low</option>
                </select>
                {(productSearch || productCategoryFilter !== "all" || productStockFilter !== "all") && (
                  <button
                    className="admin-secondary-button"
                    type="button"
                    onClick={() => {
                      setProductSearch("");
                      setProductCategoryFilter("all");
                      setProductStockFilter("all");
                    }}
                  >
                    Clear
                  </button>
                )}
              </div>

              {selectedProductIds.length > 0 && (
                <div className="admin-bulk-bar">
                  <span><strong>{selectedProductIds.length}</strong> product(s) selected</span>
                  <div className="admin-row-buttons">
                    <button
                      className="admin-secondary-button"
                      type="button"
                      onClick={() => exportProductsCsv(products.filter((p) => selectedProductIds.includes(p.id)))}
                    >
                      Export Selected
                    </button>
                    <button className="admin-small-button is-danger" type="button" onClick={() => void handleBulkDeleteProducts()}>
                      Delete Selected
                    </button>
                    <button className="admin-small-button" type="button" onClick={() => setSelectedProductIds([])}>
                      Deselect
                    </button>
                  </div>
                </div>
              )}

              <ProductsTable
                products={filteredProducts}
                inventoryRecords={inventoryRecords}
                selectedIds={selectedProductIds}
                onToggleSelect={(id) =>
                  setSelectedProductIds((curr) => (curr.includes(id) ? curr.filter((x) => x !== id) : [...curr, id]))
                }
                onToggleSelectAll={(visible) => {
                  const visibleIds = visible.map((p) => p.id);
                  const allChecked = visibleIds.every((id) => selectedProductIds.includes(id));
                  setSelectedProductIds(allChecked ? [] : visibleIds);
                }}
                onEdit={(product) => setProductDialog({ mode: "edit", product })}
                onDuplicate={(product) => setProductDialog({ mode: "duplicate", product })}
                onDelete={handleDeleteProduct}
                deletingProductId={deletingProductId}
              />
            </section>
          )}

          {/* CUSTOMERS */}
          {section === "customers" && (
            <div className="admin-panel-stack">
              {adminRequests.some((r) => (r.status || "pending") === "pending") && (
                <div className="admin-alert-banner">
                  <div>
                    <strong>Pending Admin Access Requests</strong>
                    <p>You have staff access request(s) waiting for review in Settings &amp; Security.</p>
                  </div>
                  <button className="admin-primary-button" type="button" onClick={() => navigate("/admin/settings")}>
                    Review in Settings →
                  </button>
                </div>
              )}

              <section className="admin-panel" id="customer-reminder">
                <div className="admin-panel-heading">
                  <div>
                    <h2>Send Customer Reminder</h2>
                    <p>Select a customer, edit the message, then open WhatsApp or show a Chrome notification.</p>
                  </div>
                </div>
                <form className="admin-broadcast-form" onSubmit={sendCustomerWhatsAppReminder}>
                  <div className="admin-form-grid admin-broadcast-grid">
                    <label>
                      Select Customer
                      <select
                        value={customerReminder.customerUid}
                        onChange={(event) => selectCustomerReminder(event.target.value)}
                      >
                        <option value="">Choose a customer</option>
                        {filteredCustomers.map((customer) => (
                          <option key={customer.uid} value={customer.uid}>
                            {customer.displayName || customer.email || "Customer"}{customer.phoneNumber ? ` - ${customer.phoneNumber}` : ""}
                          </option>
                        ))}
                      </select>
                    </label>
                    <label>
                      Phone
                      <input
                        value={customerReminder.phone}
                        inputMode="tel"
                        maxLength="16"
                        onChange={(event) => setCustomerReminder({ ...customerReminder, phone: event.target.value })}
                        required
                      />
                    </label>
                    <label>
                      Name
                      <input
                        value={customerReminder.name}
                        maxLength="100"
                        onChange={(event) => setCustomerReminder({ ...customerReminder, name: event.target.value })}
                      />
                    </label>
                    <label className="admin-form-wide">
                      Reminder Message
                      <textarea
                        value={customerReminder.message}
                        maxLength="1000"
                        rows="4"
                        onChange={(event) => setCustomerReminder({ ...customerReminder, message: event.target.value })}
                        required
                      />
                    </label>
                  </div>
                  <div className="admin-row-buttons" style={{ marginTop: 14 }}>
                    <button className="admin-primary-button" type="submit">Open WhatsApp Reminder</button>
                    <button className="admin-secondary-button" type="button" onClick={() => void sendCustomerChromeReminder()}>
                      Show Chrome Notification
                    </button>
                  </div>
                </form>
              </section>

              <section className="admin-panel">
                <div className="admin-panel-heading">
                  <div>
                    <h2>Customer Accounts ({filteredCustomers.length})</h2>
                    <p>View customer profiles, spending, order history, rewards, and personal discounts.</p>
                  </div>
                  <button className="admin-secondary-button" type="button" onClick={exportCustomersCsv}>
                    ↓ Export CSV
                  </button>
                </div>

                <div className="admin-table-toolbar">
                  <input
                    aria-label="Search customers"
                    className="admin-search"
                    placeholder="Search name, email, phone..."
                    value={customerSearch}
                    onChange={(event) => setCustomerSearch(event.target.value)}
                  />
                  <select className="admin-filter" aria-label="Filter accounts" value={customerStatusFilter} onChange={(event) => setCustomerStatusFilter(event.target.value)}>
                    <option value="all">All accounts</option>
                    <option value="active">Active</option>
                    <option value="disabled">Disabled</option>
                  </select>
                  <select className="admin-filter" aria-label="Sort customers" value={customerSort} onChange={(event) => setCustomerSort(event.target.value)}>
                    <option value="newest">Newest joined</option>
                    <option value="spending">Highest spending</option>
                    <option value="orders">Most orders</option>
                    <option value="name">Name A–Z</option>
                  </select>
                </div>

                {selectedCustomerUids.length > 0 && (
                  <div className="admin-bulk-bar">
                    <strong>{selectedCustomerUids.length} customer(s) selected</strong>
                    <button
                      className="admin-small-button"
                      type="button"
                      onClick={() => setSelectedCustomerUids([])}
                    >
                      Clear selection
                    </button>
                  </div>
                )}

                <CustomersTable
                  customers={filteredCustomers}
                  selectedIds={selectedCustomerUids}
                  onToggleSelect={(uid) => setSelectedCustomerUids((current) => (
                    current.includes(uid) ? current.filter((id) => id !== uid) : [...current, uid]
                  ))}
                  onToggleSelectAll={(visibleCustomers) => setSelectedCustomerUids((current) => {
                    const visibleUids = visibleCustomers.map((customer) => customer.uid);
                    const allVisibleSelected = visibleUids.every((uid) => current.includes(uid));
                    return allVisibleSelected
                      ? current.filter((uid) => !visibleUids.includes(uid))
                      : [...new Set([...current, ...visibleUids])];
                  })}
                  onInspectCustomer={setInspectingCustomer}
                  onAddDiscount={(customer) => setDiscountDialog({ mode: "add", customerUid: customer.uid })}
                  onSendReminder={selectCustomerReminderFromRow}
                  onToggleStatus={handleToggleCustomerStatus}
                  togglingUid={togglingCustomerUid}
                />
              </section>
            </div>
          )}
        </>
      )}

      {/* Shared Modals */}
      {productDialog && (
        <ProductEditorModal
          key={`${productDialog.mode}-${productDialog.product?.id || "new"}`}
          mode={productDialog.mode}
          product={productDialog.product}
          categories={categories}
          onClose={() => setProductDialog(null)}
          onSave={handleSaveProduct}
        />
      )}

      {csvImportOpen && (
        <CsvImportModal
          categories={categories}
          onClose={() => setCsvImportOpen(false)}
          onImport={handleImportProductsCsv}
        />
      )}

      {discountDialog && (
        <PersonalDiscountModal
          customers={customers}
          discount={discountDialog.discount}
          initialCustomerUid={discountDialog.customerUid}
          onClose={() => setDiscountDialog(null)}
          onSave={handleSavePersonalDiscount}
        />
      )}

      {inspectingOrder && (
        <OrderDetailsModal
          order={inspectingOrder}
          storeSettings={storeSettings}
          onStatusChange={handleOrderStatusChange}
          onPaymentStatusChange={handlePaymentStatusChange}
          updatingOrderId={updatingOrderId}
          onClose={() => setInspectingOrder(null)}
        />
      )}

      {inspectingCustomer && (
        <CustomerDetailsModal
          customer={inspectingCustomer}
          discounts={personalDiscounts.filter((d) => d.customerUid === inspectingCustomer.uid)}
          orders={inspectingCustomer.orders || []}
          onAddDiscount={(cust) => {
            setInspectingCustomer(null);
            setDiscountDialog({ mode: "add", customerUid: cust.uid });
          }}
          onClose={() => setInspectingCustomer(null)}
        />
      )}

      {cancelOrderId && (
        <CancelOrderModal
          orderId={cancelOrderId}
          onClose={() => setCancelOrderId("")}
          onConfirm={async (orderId, reason) => {
            await applyOrderStatusChange(orderId, "cancelled", reason);
            setCancelOrderId("");
          }}
        />
      )}
    </AdminLayout>
  );
}
