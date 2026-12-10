import { useEffect, useMemo, useState } from "react";
import { RevenueAreaChart } from "../components/admin/AdminCharts.jsx";
import { StockAdjustModal, TrackingUpdateModal } from "../components/admin/AdminModals.jsx";
import {
  exportCsv,
  formatDate,
  formatDateTime,
  formatStatusLabel,
  getPersonalDiscountStatus,
  getStockState,
  toDateObj,
  toIsoDateOnly,
} from "../components/admin/adminHelpers.js";
import {
  broadcastAdminNotification,
  deleteAdminModuleRecord,
  getAdminActionErrorMessage,
  listAdminModuleRecords,
  saveAdminModuleRecord,
} from "../services/adminService.js";
import { formatPrice } from "../utils/formatPrice.js";

const moduleInfo = {
  inventory: ["Inventory Management", "Monitor stock levels, low-stock alerts, adjustments, and movement ledger."],
  categories: ["Category Management", "Organize storefront categories, subcategories, and product counts."],
  discounts: ["Discounts & Coupons", "Manage promo coupon codes and personalized customer offers."],
  shipping: ["Shipping & Delivery", "Configure delivery methods, free-shipping thresholds, and shipment tracking."],
  reports: ["Reports & Analytics", "Generate daily, weekly, monthly, and yearly sales and operational reports."],
  notifications: ["Notification Center", "Stay informed on new orders, signups, stock alerts, and payment events."],
  settings: ["Settings & Security", "Configure store branding, INR & tax rules, RBAC permissions, and audit logs."],
};

const categoryDefaults = {
  Goat: "Fresh bone-in and boneless goat cuts.",
  Sheep: "Tender sheep chops, ribs, and shoulder cuts.",
  Mutton: "Fresh mutton mince and slow-cook specials.",
};

function slug(value) {
  return String(value || "").trim().toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "").slice(0, 30) || "record";
}

function normalizeWhatsAppPhone(value) {
  let digits = String(value || "").replace(/\D/g, "");
  if (digits.startsWith("91") && digits.length === 12) digits = digits.slice(2);
  if (digits.length === 10) digits = `91${digits}`;
  return digits;
}

function openWhatsAppReminder(phone, message) {
  const normalizedPhone = normalizeWhatsAppPhone(phone);
  if (!normalizedPhone) return false;
  const url = `https://wa.me/${normalizedPhone}?text=${encodeURIComponent(message)}`;
  window.open(url, "_blank", "noopener,noreferrer");
  return true;
}

function KpiIcon({ kind }) {
  const icons = {
    box: <><path d="m12 3 8 4.5v9L12 21l-8-4.5v-9L12 3Z" /><path d="m4.5 7.8 7.5 4.3 7.5-4.3M12 12v9" /></>,
    rupee: <path d="M7 5h10M7 9.5h10M11 5c2.2 0 3.5 1.1 3.5 3S13.2 11 11 11H8l6.5 8" />,
    alert: <><path d="M12 4 3.5 19h17L12 4Z" /><path d="M12 10v4M12 17h.01" /></>,
    check: <path d="m5 12.5 4.2 4.2L19 7" />,
    trend: <path d="M4 18V6M4 18h16M8 14l3.5-3.5 2.5 2 4.5-5" />,
  };
  return <svg viewBox="0 0 24 24" aria-hidden="true">{icons[kind]}</svg>;
}

function ModuleMetric({ label, value, note, icon = "box", tone = "maroon" }) {
  return (
    <article className="admin-kpi-card">
      <div className="admin-kpi-head">
        <p>{label}</p>
        <span className={`admin-kpi-icon is-${tone}`} aria-hidden="true"><KpiIcon kind={icon} /></span>
      </div>
      <strong>{value}</strong>
      <span>{note}</span>
    </article>
  );
}

export default function AdminModules({
  module,
  sharedOrders = [],
  sharedProducts = [],
  sharedCustomers = [],
  sharedPersonalDiscounts = [],
  sharedAdminRequests = [],
  sharedSettings = {},
  onOpenPersonalDiscountModal,
  onSavePersonalDiscount,
  onDeletePersonalDiscount,
  onApproveAdmin,
  onRejectAdmin,
  onGrantAdmin,
  onRefreshShared,
}) {
  const backendModule = module === "discounts" ? "coupons" : module;

  const [records, setRecords] = useState([]);
  const [movementRows, setMovementRows] = useState([]);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const [reloadKey, setReloadKey] = useState(0);

  // Inventory states
  const [inventoryTab, setInventoryTab] = useState("stock");
  const [inventorySearch, setInventorySearch] = useState("");
  const [inventoryStateFilter, setInventoryStateFilter] = useState("all");
  const [stockProduct, setStockProduct] = useState(null);

  // Category / Coupon / Shipping method modal editor
  const [editing, setEditing] = useState(null);
  const [form, setForm] = useState({});

  // Discounts tabs
  const [discountTab, setDiscountTab] = useState("coupons");

  // Shipping tabs & tracking
  const [shippingTab, setShippingTab] = useState("deliveries");
  const [deliveryFilter, setDeliveryFilter] = useState("active");
  const [addressSearch, setAddressSearch] = useState("");
  const [trackingOrder, setTrackingOrder] = useState(null);

  // Reports states
  const [reportType, setReportType] = useState("sales");
  const [reportRange, setReportRange] = useState("30d");
  const [reportFrom, setReportFrom] = useState("");
  const [reportTo, setReportTo] = useState("");

  // Notification states
  const [broadcastForm, setBroadcastForm] = useState({
    title: "Sunday Fresh Cuts Offer — Up to 30% Off!",
    imageUrl: "/hero-butcher.jpg",
    clickLink: "/offers",
    message: "Order fresh goat, sheep & mutton cuts before Saturday night for chilled Sunday delivery.",
  });
  const [notifFilter, setNotifFilter] = useState("all");

  // Settings states
  const [settingsTab, setSettingsTab] = useState("store");
  const [grantEmail, setGrantEmail] = useState("");
  const [grantingEmail, setGrantingEmail] = useState(false);
  const [processingRequestUid, setProcessingRequestUid] = useState("");

  useEffect(() => {
    let active = true;
    async function load() {
      if (module === "reports") {
        setLoading(false);
        return;
      }
      setLoading(true);
      setError("");
      try {
        const list = await listAdminModuleRecords(backendModule);
        if (!active) return;
        setRecords(list);
        if (module === "inventory") {
          const moves = await listAdminModuleRecords("inventory-movements").catch(() => []);
          if (active) setMovementRows(moves);
        }
      } catch (loadError) {
        if (active) setError(getAdminActionErrorMessage(loadError, "Could not load this module."));
      } finally {
        if (active) setLoading(false);
      }
    }
    void load();
    return () => { active = false; };
  }, [module, backendModule, reloadKey]);

  const currentSettings = useMemo(() => {
    if (module === "settings") {
      return records.find((r) => r.recordKey === "store-settings") || records[0] || sharedSettings || {};
    }
    return sharedSettings || {};
  }, [module, records, sharedSettings]);

  useEffect(() => {
    if (module === "settings" && !loading) {
      const s = currentSettings || {};
      setForm({
        storeName: s.storeName || "Mekala.Store",
        tagline: s.tagline || "Sheep & Goat Butcher",
        supportPhone: s.supportPhone || "+91 7799272575",
        supportEmail: s.supportEmail || "srikanthmekala500@gmail.com",
        taxRegistration: s.taxRegistration || "",
        currency: s.currency || "INR (₹) — Indian Rupee",
        address: s.address || "Opposite Yellamma Temple, Indiramma Colony, Siddipet, Telangana",
        logoUrl: s.logoUrl || "/mekala-logo.png",
        taxEnabled: s.taxEnabled === true,
        taxLabel: s.taxLabel || "GST",
        taxRate: s.taxRate ?? 0,
        defaultShippingCharge: s.defaultShippingCharge ?? 0,
        freeShippingThreshold: s.freeShippingThreshold ?? 1000,
        newOrderAlerts: s.newOrderAlerts !== false,
        lowStockAlerts: s.lowStockAlerts !== false,
        paymentFailureAlerts: s.paymentFailureAlerts !== false,
        adminRequestAlerts: s.adminRequestAlerts !== false,
      });
    }
  }, [module, loading, currentSettings]);

  function refreshAll() {
    setReloadKey((v) => v + 1);
    onRefreshShared?.();
  }

  // Categories combined with built-in/catalog categories
  const categories = useMemo(() => {
    const savedByName = new Map(records.map((r) => [r.name?.toLowerCase(), r]));
    const defaults = [...new Set(sharedProducts.map((p) => p.category).filter(Boolean))].map(
      (name) =>
        savedByName.get(name.toLowerCase()) || {
          name,
          description: categoryDefaults[name] || "",
          subcategories:
            name === "Goat"
              ? ["Curry Cut", "Boneless", "Biryani Cut"]
              : name === "Sheep"
                ? ["Chops", "Shoulder", "Curry Cut"]
                : name === "Mutton"
                  ? ["Mince", "Specials"]
                  : [],
          recordKey: `category-${slug(name)}`,
          virtual: true,
          active: true,
        },
    );
    const saved = records.filter(
      (r) => !defaults.some((item) => item.name.toLowerCase() === r.name?.toLowerCase()),
    );
    return [...defaults, ...saved];
  }, [sharedProducts, records]);

  // Inventory computed stats
  const inventoryStats = useMemo(() => {
    let totalUnits = 0;
    let retailValue = 0;
    let lowStock = 0;
    let outOfStock = 0;
    let trackedCount = 0;

    sharedProducts.forEach((product) => {
      const stock = getStockState(product, records);
      if (stock.tracked) {
        trackedCount += 1;
        totalUnits += stock.quantity;
        retailValue += stock.value;
        if (stock.state === "out_of_stock") outOfStock += 1;
        else if (stock.state === "low_stock") lowStock += 1;
      }
    });
    return { totalUnits, retailValue, lowStock, outOfStock, trackedCount };
  }, [sharedProducts, records]);

  const filteredInventoryProducts = useMemo(() => {
    const q = inventorySearch.trim().toLowerCase();
    return sharedProducts.filter((product) => {
      const stock = getStockState(product, records);
      const matchesText = `${product.name || ""} ${product.category || ""} ${stock.sku || ""}`.toLowerCase().includes(q);
      const matchesState = inventoryStateFilter === "all" || stock.state === inventoryStateFilter;
      return matchesText && matchesState;
    });
  }, [sharedProducts, records, inventorySearch, inventoryStateFilter]);

  // Shipping separated into tracking records vs methods
  const shippingMethods = useMemo(() => records.filter((r) => r.recordType !== "tracking"), [records]);
  const trackingByOrderId = useMemo(() => {
    const map = new Map();
    records
      .filter((r) => r.recordType === "tracking" && r.orderId)
      .forEach((r) => map.set(r.orderId, r));
    return map;
  }, [records]);

  const filteredDeliveries = useMemo(() => {
    return sharedOrders.filter((order) => {
      const status = order.status || "pending_confirmation";
      if (deliveryFilter === "active") return !["delivered", "completed", "cancelled"].includes(status);
      if (deliveryFilter === "out_for_delivery") return status === "out_for_delivery";
      if (deliveryFilter === "delivered") return ["delivered", "completed"].includes(status);
      return true;
    });
  }, [sharedOrders, deliveryFilter]);

  const savedCustomerAddresses = useMemo(() => {
    const q = addressSearch.trim().toLowerCase();
    const list = [];
    sharedCustomers.forEach((customer) => {
      (customer.addresses || []).forEach((addr) => {
        const line = [addr.line1, addr.line2, addr.city, addr.state, addr.postalCode].filter(Boolean).join(", ");
        if (`${customer.displayName || ""} ${addr.recipient || ""} ${line} ${addr.phone || ""}`.toLowerCase().includes(q)) {
          list.push({
            id: addr.id || addr.$id || `${customer.uid}-${list.length}`,
            customerName: customer.displayName || customer.email || "Customer",
            label: addr.label || "Saved",
            recipient: addr.recipient || customer.displayName || "—",
            phone: addr.phone || customer.phoneNumber || "—",
            address: line,
          });
        }
      });
    });
    return list;
  }, [sharedCustomers, addressSearch]);

  // Reports analytics
  const reportStats = useMemo(() => {
    const now = new Date();
    const daysMap = { "7d": 7, "30d": 30, "90d": 90, "365d": 365 };
    const cutoff = daysMap[reportRange] ? new Date(now.getTime() - daysMap[reportRange] * 86400000) : null;

    const scopedOrders = sharedOrders.filter((order) => {
      const d = toDateObj(order.createdAt);
      if (!d) return false;
      const iso = toIsoDateOnly(d);
      if (cutoff && reportRange !== "custom" && d < cutoff) return false;
      if (reportFrom && iso < reportFrom) return false;
      if (reportTo && iso > reportTo) return false;
      return true;
    });

    const activeOrders = scopedOrders.filter((o) => o.status !== "cancelled");
    const periodRevenue = activeOrders.reduce((s, o) => s + Number(o.total || 0), 0);
    const collected = activeOrders
      .filter((o) => o.paymentStatus === "collected")
      .reduce((s, o) => s + Number(o.total || 0), 0);
    const discountsGiven = activeOrders.reduce((s, o) => s + Number(o.discountAmount || o.discount || 0), 0);
    const cancelledCount = scopedOrders.filter((o) => o.status === "cancelled" || o.paymentStatus === "refunded").length;
    const aov = activeOrders.length ? periodRevenue / activeOrders.length : 0;

    // Daily rows
    const byDate = new Map();
    activeOrders.forEach((order) => {
      const iso = toIsoDateOnly(order.createdAt);
      if (!iso) return;
      const prev = byDate.get(iso) || { date: iso, orders: 0, revenue: 0, discounts: 0 };
      prev.orders += 1;
      prev.revenue += Number(order.total || 0);
      prev.discounts += Number(order.discountAmount || order.discount || 0);
      byDate.set(iso, prev);
    });
    const dailyRows = [...byDate.values()].sort((a, b) => b.date.localeCompare(a.date));
    const chartPoints = [...dailyRows]
      .reverse()
      .map((row) => ({ label: row.date, fullLabel: row.date, revenue: row.revenue, orders: row.orders }));

    // Product performance
    const byProduct = new Map();
    activeOrders.forEach((order) => {
      (order.items || []).forEach((item) => {
        const key = item.id || item.name || "cut";
        const qty = Number(item.quantity || 1);
        const rev = Number(item.lineTotal ?? Number(item.price || 0) * qty);
        const prev = byProduct.get(key) || { name: item.name || "Product", category: item.category || "—", units: 0, revenue: 0 };
        prev.units += qty;
        prev.revenue += rev;
        byProduct.set(key, prev);
      });
    });
    const productRows = [...byProduct.values()].sort((a, b) => b.revenue - a.revenue);

    // Category revenue
    const prodCatMap = new Map(sharedProducts.map((p) => [p.id, p.category]));
    const byCategory = new Map();
    activeOrders.forEach((order) => {
      (order.items || []).forEach((item) => {
        const cat = item.category || prodCatMap.get(item.id) || "Other";
        const qty = Number(item.quantity || 1);
        const rev = Number(item.lineTotal ?? Number(item.price || 0) * qty);
        const prev = byCategory.get(cat) || { category: cat, units: 0, revenue: 0 };
        prev.units += qty;
        prev.revenue += rev;
        byCategory.set(cat, prev);
      });
    });
    const categoryRows = [...byCategory.values()].sort((a, b) => b.revenue - a.revenue);

    // Status breakdown
    const byStatus = new Map();
    scopedOrders.forEach((order) => {
      const st = order.status || "pending_confirmation";
      const prev = byStatus.get(st) || { status: st, orders: 0, revenue: 0 };
      prev.orders += 1;
      prev.revenue += Number(order.total || 0);
      byStatus.set(st, prev);
    });
    const statusRows = [...byStatus.values()];

    return {
      activeCount: activeOrders.length,
      periodRevenue: Math.round(periodRevenue),
      collected: Math.round(collected),
      aov: Math.round(aov),
      discountsGiven: Math.round(discountsGiven),
      cancelledCount,
      dailyRows,
      chartPoints,
      productRows,
      categoryRows,
      statusRows,
    };
  }, [sharedOrders, sharedProducts, reportRange, reportFrom, reportTo]);

  // Notifications
  const notificationRows = useMemo(() => {
    const readById = new Map(records.map((r) => [r.entityId, r]));
    const rows = sharedOrders.slice(0, 50).map((order) => {
      const id = order.orderId || order.id;
      return {
        id,
        type: "orders",
        title: `New order #${String(id).slice(-8)}`,
        message: `${order.customerName || "Customer"} placed an order for ${formatPrice(order.total || 0)}.`,
        createdAt: order.createdAt,
        record: readById.get(id),
      };
    });
    return rows.filter((item) => {
      if (notifFilter === "unread") return !item.record?.read;
      if (notifFilter === "orders") return item.type === "orders";
      return true;
    });
  }, [sharedOrders, records, notifFilter]);

  const unreadNotifCount = useMemo(
    () => notificationRows.filter((item) => !item.record?.read).length,
    [notificationRows],
  );

  // Activity logs for Settings -> Activity Logs tab
  const activityLogs = useMemo(() => {
    return sharedOrders.slice(0, 25).map((order) => ({
      id: order.id,
      time: order.updatedAt || order.createdAt,
      action: `Order #${String(order.id).slice(-8)} · ${formatStatusLabel(order.status)}`,
      detail: `${order.customerName || "Customer"} · ${formatPrice(order.total || 0)} · Payment: ${order.paymentStatus || "due"}`,
    }));
  }, [sharedOrders]);

  // Handlers
  function beginEdit(record = null) {
    setError("");
    setNotice("");
    setEditing(record || {});
    if (module === "categories") {
      setForm({
        name: record?.name || "",
        description: record?.description || categoryDefaults[record?.name] || "",
        subcategories: (record?.subcategories || []).join(", "),
        active: record?.active !== false,
      });
    } else if (module === "discounts") {
      setForm({
        code: record?.code || "",
        discountType: record?.discountType || "percentage",
        discountValue: record?.discountValue ?? 10,
        minimumOrderAmount: record?.minimumOrderAmount ?? 0,
        maximumDiscountAmount: record?.maximumDiscountAmount ?? 0,
        usageLimit: record?.usageLimit ?? 0,
        startsAt: record?.startsAt || "",
        expiresAt: record?.expiresAt || "",
        firstOrderOnly: record?.firstOrderOnly === true,
        active: record?.active !== false,
      });
    } else if (module === "shipping") {
      setForm({
        name: record?.name || "",
        description: record?.description || "",
        charge: record?.charge ?? 0,
        freeShippingThreshold: record?.freeShippingThreshold ?? 1000,
        deliveryEstimate: record?.deliveryEstimate || "Same day",
        active: record?.active !== false,
      });
    }
  }

  async function saveRecord(event) {
    event.preventDefault();
    setSaving(true);
    setError("");
    setNotice("");
    try {
      let payload = { ...form };
      let recordKey = editing?.recordKey;
      if (module === "categories") {
        payload.subcategories = String(form.subcategories || "")
          .split(",")
          .map((item) => item.trim())
          .filter(Boolean);
        recordKey = recordKey || `category-${slug(form.name)}`;
      } else if (module === "discounts") {
        payload.code = String(form.code || "").trim().toUpperCase();
        recordKey = recordKey || `coupon-${slug(payload.code)}`.slice(0, 36);
        payload.discountValue = Number(payload.discountValue);
        payload.minimumOrderAmount = Number(payload.minimumOrderAmount || 0);
        payload.maximumDiscountAmount = Number(payload.maximumDiscountAmount || 0);
        payload.usageLimit = Number(payload.usageLimit || 0);
        payload.usedCount = Number(editing?.usedCount || 0);
      } else if (module === "shipping") {
        recordKey = recordKey || `shipping-${slug(form.name)}`;
        payload.charge = Number(payload.charge || 0);
        payload.freeShippingThreshold = Number(payload.freeShippingThreshold || 0);
      } else if (module === "settings") {
        recordKey = "store-settings";
        payload.taxRate = Number(form.taxRate || 0);
        payload.defaultShippingCharge = Number(form.defaultShippingCharge || 0);
        payload.freeShippingThreshold = Number(form.freeShippingThreshold || 0);
      }
      await saveAdminModuleRecord(backendModule, recordKey, payload);
      setEditing(null);
      setNotice("Changes saved.");
      refreshAll();
    } catch (saveError) {
      setError(getAdminActionErrorMessage(saveError, "Could not save your changes."));
    } finally {
      setSaving(false);
    }
  }

  async function removeRecord(record) {
    if (module === "categories" && sharedProducts.some((p) => p.category === record.name)) {
      setError("Move or reassign the products in this category before deleting it.");
      return;
    }
    if (!window.confirm(`Delete ${record.name || record.code || "this record"}?`)) return;
    setError("");
    setNotice("");
    try {
      await deleteAdminModuleRecord(backendModule, record.recordKey);
      setRecords((curr) => curr.filter((item) => item.recordKey !== record.recordKey));
      setNotice("Record deleted.");
    } catch (deleteError) {
      setError(getAdminActionErrorMessage(deleteError, "Could not delete this record."));
    }
  }

  async function saveStock(stockForm) {
    if (!stockProduct) return;
    setSaving(true);
    setError("");
    setNotice("");
    const current = records.find((item) => item.productId === stockProduct.id);
    const nextQuantity = Number(stockForm.availableStock);
    const previousQuantity = Number(current?.availableStock || 0);
    try {
      await saveAdminModuleRecord("inventory", stockProduct.id, {
        productId: stockProduct.id,
        sku: stockForm.sku.trim(),
        availableStock: nextQuantity,
        threshold: Number(stockForm.threshold),
      });
      if (nextQuantity !== previousQuantity) {
        await saveAdminModuleRecord("inventory-movements", undefined, {
          productId: stockProduct.id,
          productName: stockProduct.name,
          type: nextQuantity > previousQuantity ? "stock-in" : "stock-out",
          quantity: Math.abs(nextQuantity - previousQuantity) || 1,
          note: stockForm.note.trim() || "Manual stock adjustment",
          createdAt: new Date().toISOString(),
        });
      }
      setStockProduct(null);
      setNotice(`Stock level saved for ${stockProduct.name}.`);
      refreshAll();
    } catch (saveError) {
      setError(getAdminActionErrorMessage(saveError, "Could not save stock level."));
    } finally {
      setSaving(false);
    }
  }

  async function saveTracking(trackingForm) {
    if (!trackingOrder) return;
    setSaving(true);
    setError("");
    setNotice("");
    try {
      const recordKey = `trk-${String(trackingOrder.id).replace(/[^A-Za-z0-9_.-]/g, "").slice(-28)}`;
      await saveAdminModuleRecord("shipping", recordKey, {
        recordType: "tracking",
        name: `Tracking #${String(trackingOrder.id).slice(-8)}`,
        charge: 0,
        freeShippingThreshold: 0,
        active: true,
        orderId: trackingOrder.id,
        courier: trackingForm.courier.trim(),
        trackingNumber: trackingForm.trackingNumber.trim(),
        estimatedDelivery: trackingForm.estimatedDelivery,
        notes: trackingForm.notes.trim(),
      });
      setTrackingOrder(null);
      setNotice(`Tracking updated for order #${String(trackingOrder.id).slice(-8)}.`);
      refreshAll();
    } catch (err) {
      setError(getAdminActionErrorMessage(err, "Could not save tracking info."));
    } finally {
      setSaving(false);
    }
  }

  async function markNotificationRead(notification) {
    try {
      const recordKey = `read-${String(notification.id).replace(/[^A-Za-z0-9_.-]/g, "").slice(-29)}`;
      await saveAdminModuleRecord("notifications", recordKey, {
        entityId: notification.id,
        title: notification.title,
        message: notification.message,
        read: true,
      });
      setRecords((curr) => [
        ...curr.filter((r) => r.entityId !== notification.id),
        { recordKey, entityId: notification.id, read: true },
      ]);
      onRefreshShared?.();
    } catch (readError) {
      setError(getAdminActionErrorMessage(readError, "Could not update notification status."));
    }
  }

  async function markAllRead() {
    setSaving(true);
    setError("");
    try {
      await Promise.all(notificationRows.filter((item) => !item.record?.read).map(markNotificationRead));
      setNotice("All notifications marked as read.");
    } finally {
      setSaving(false);
    }
  }

  function sendOrderWhatsAppReminder(order) {
    const phone = order.phone || order.phoneNumber;
    const customerName = order.customerName || order.name || "Customer";
    const orderId = String(order.orderId || order.id || "").slice(-8);
    if (!normalizeWhatsAppPhone(phone)) {
      setError("This order does not have a valid phone number.");
      return;
    }
    const message = `Hi ${customerName}! This is a reminder regarding your Mekala.Store order${orderId ? ` #${orderId}` : ""}. Please let us know if you need any update or have a question.`;
    openWhatsAppReminder(phone, message);
    setError("");
    setNotice("WhatsApp opened with the order reminder ready to send.");
  }

  async function saveBroadcast(event) {
    event.preventDefault();
    setSaving(true);
    setError("");
    setNotice("");
    try {
      const result = await broadcastAdminNotification(broadcastForm);
      setNotice(`Notification sent to ${result?.sent || 0} subscribed customer(s).`);
    } catch (sendError) {
      setError(getAdminActionErrorMessage(sendError, "Could not send notification."));
    } finally {
      setSaving(false);
    }
  }

  async function testPreviewNotification() {
    if (typeof window === "undefined" || !("Notification" in window)) {
      setNotice(`Preview: "${broadcastForm.title}" — ${broadcastForm.message}`);
      return;
    }
    let permission = Notification.permission;
    if (permission === "default") {
      permission = await Notification.requestPermission();
    }
    if (permission === "granted") {
      new Notification(broadcastForm.title || "Mekala.Store Offer", {
        body: broadcastForm.message,
        icon: broadcastForm.imageUrl || "/mekala-logo.png",
      });
      setNotice("Chrome test notification triggered.");
    } else {
      setNotice(`Browser notifications blocked — Preview: "${broadcastForm.title}"`);
    }
  }

  function handleLogoUpload(event) {
    const file = event.target.files?.[0];
    if (!file) return;
    if (file.size > 150 * 1024) {
      setError("Please choose a logo image under 150 KB or paste an image URL.");
      return;
    }
    const reader = new FileReader();
    reader.onload = () => {
      setForm((curr) => ({ ...curr, logoUrl: String(reader.result || "") }));
    };
    reader.readAsDataURL(file);
  }

  const [title, description] = moduleInfo[module] || ["Admin Module", ""];

  return (
    <>
      <div className="admin-page-heading">
        <div>
          <p className="admin-eyebrow">MEKALA.STORE ENTERPRISE</p>
          <h1>{title}</h1>
          <p>{description}</p>
        </div>
        <button className={`admin-refresh-button${loading ? " is-spinning" : ""}`} type="button" onClick={refreshAll}>
          <svg viewBox="0 0 24 24" aria-hidden="true">
            <path d="M20 11a8 8 0 1 0-2.34 5.66M20 4v7h-7" />
          </svg>
          <span>Refresh Data</span>
        </button>
      </div>

      {error && <p className="admin-error" role="alert">{error}</p>}
      {notice && <p className="admin-success" role="status">{notice}</p>}
      {loading && (
        <div className="admin-loading">
          <span className="admin-spinner" />
          Loading {title.toLowerCase()}…
        </div>
      )}

      {/* INVENTORY */}
      {!loading && module === "inventory" && (
        <>
          <div className="admin-kpi-grid">
            <ModuleMetric
              label="Total Available Stock"
              value={`${inventoryStats.totalUnits} units`}
              note={`${inventoryStats.trackedCount} of ${sharedProducts.length} products tracked`}
              icon="box"
              tone="maroon"
            />
            <ModuleMetric
              label="Inventory Retail Value"
              value={formatPrice(inventoryStats.retailValue)}
              note="Based on current selling prices"
              icon="rupee"
              tone="green"
            />
            <ModuleMetric
              label="Low-Stock Alerts"
              value={inventoryStats.lowStock}
              note="At or below threshold"
              icon="alert"
              tone="amber"
            />
            <ModuleMetric
              label="Out of Stock"
              value={inventoryStats.outOfStock}
              note="Needs immediate restock"
              icon="alert"
              tone="maroon"
            />
          </div>

          <div className="admin-tabs">
            <button className={inventoryTab === "stock" ? "is-active" : ""} onClick={() => setInventoryTab("stock")} type="button">
              Stock Levels ({sharedProducts.length})
            </button>
            <button className={inventoryTab === "history" ? "is-active" : ""} onClick={() => setInventoryTab("history")} type="button">
              Stock Movement History ({movementRows.length})
            </button>
          </div>

          <section className="admin-panel">
            <div className="admin-panel-heading">
              <div>
                <h2>{inventoryTab === "stock" ? "Product-Wise Inventory" : "Stock Movement History"}</h2>
                <p>Adjust stock levels, set thresholds, and prevent overselling.</p>
              </div>
              <button
                className="admin-secondary-button"
                type="button"
                onClick={() =>
                  exportCsv("mekala-inventory.csv", [
                    ["Product", "Category", "Weight", "SKU", "Available Stock", "Threshold", "Stock Value", "Status"],
                    ...sharedProducts.map((p) => {
                      const s = getStockState(p, records);
                      return [p.name, p.category, p.weight, s.sku || "", s.tracked ? s.quantity : "Untracked", s.threshold, s.value, s.label];
                    }),
                  ])
                }
              >
                ↓ Export Inventory CSV
              </button>
            </div>

            {inventoryTab === "stock" ? (
              <>
                <div className="admin-table-toolbar">
                  <input
                    className="admin-search"
                    placeholder="Search product or SKU..."
                    value={inventorySearch}
                    onChange={(e) => setInventorySearch(e.target.value)}
                  />
                  <select className="admin-filter" value={inventoryStateFilter} onChange={(e) => setInventoryStateFilter(e.target.value)}>
                    <option value="all">All stock states</option>
                    <option value="in_stock">In stock</option>
                    <option value="low_stock">Low stock</option>
                    <option value="out_of_stock">Out of stock</option>
                    <option value="untracked">Untracked</option>
                  </select>
                </div>

                <div className="admin-table-wrap">
                  <table className="admin-table admin-enterprise-table">
                    <thead>
                      <tr>
                        <th>PRODUCT</th>
                        <th>SKU</th>
                        <th>AVAILABLE STOCK</th>
                        <th>THRESHOLD</th>
                        <th>STOCK VALUE</th>
                        <th>STATUS</th>
                        <th>ACTION</th>
                      </tr>
                    </thead>
                    <tbody>
                      {filteredInventoryProducts.map((product) => {
                        const stock = getStockState(product, records);
                        return (
                          <tr key={product.id}>
                            <td>
                              <div className="admin-product-cell">
                                <img src={product.image} alt="" />
                                <div>
                                  <strong>{product.name}</strong>
                                  <small className="admin-cell-subtitle">{product.category} · {product.weight}</small>
                                </div>
                              </div>
                            </td>
                            <td>{stock.sku || "—"}</td>
                            <td><strong>{stock.tracked ? `${stock.quantity} units` : "Not configured"}</strong></td>
                            <td>{stock.threshold}</td>
                            <td>{stock.tracked ? formatPrice(stock.value) : "—"}</td>
                            <td><span className={`admin-pill is-stock-${stock.state}`}>{stock.label}</span></td>
                            <td>
                              <button className="admin-small-button" type="button" onClick={() => setStockProduct(product)}>
                                {stock.tracked ? "Adjust Stock" : "Initialize Stock"}
                              </button>
                            </td>
                          </tr>
                        );
                      })}
                    </tbody>
                  </table>
                </div>
              </>
            ) : movementRows.length ? (
              <div className="admin-table-wrap">
                <table className="admin-table admin-enterprise-table">
                  <thead>
                    <tr><th>DATE</th><th>PRODUCT</th><th>MOVEMENT</th><th>QUANTITY</th><th>NOTE</th></tr>
                  </thead>
                  <tbody>
                    {movementRows
                      .slice()
                      .sort((a, b) => String(b.createdAt).localeCompare(String(a.createdAt)))
                      .map((row) => (
                        <tr key={row.recordKey}>
                          <td>{formatDateTime(row.createdAt)}</td>
                          <td><strong>{row.productName}</strong></td>
                          <td><span className={`admin-pill ${row.type === "stock-in" ? "is-active" : "is-cancelled"}`}>{row.type}</span></td>
                          <td><strong>{row.quantity}</strong></td>
                          <td>{row.note}</td>
                        </tr>
                      ))}
                  </tbody>
                </table>
              </div>
            ) : (
              <div className="admin-empty">Stock movement history will appear after the first adjustment.</div>
            )}
          </section>

          {stockProduct && (
            <StockAdjustModal
              product={stockProduct}
              currentStock={records.find((r) => r.productId === stockProduct.id)}
              saving={saving}
              onClose={() => setStockProduct(null)}
              onSave={saveStock}
            />
          )}
        </>
      )}

      {/* CATEGORIES */}
      {!loading && module === "categories" && (
        <section className="admin-panel">
          <div className="admin-panel-heading">
            <div>
              <h2>Category &amp; Subcategory Management ({categories.length})</h2>
              <p>Organize catalog categories, images, subcategories, and storefront visibility.</p>
            </div>
            <button className="admin-primary-button" type="button" onClick={() => beginEdit()}>
              + Add Category
            </button>
          </div>

          <div className="admin-table-wrap">
            <table className="admin-table admin-enterprise-table">
              <thead>
                <tr><th>CATEGORY</th><th>SUBCATEGORIES</th><th>PRODUCTS</th><th>STATUS</th><th>ACTIONS</th></tr>
              </thead>
              <tbody>
                {categories.map((item) => (
                  <tr key={item.recordKey}>
                    <td>
                      <strong>{item.name}</strong>
                      <small className="admin-cell-subtitle">{item.description || categoryDefaults[item.name] || "Store category"}</small>
                    </td>
                    <td>
                      {(item.subcategories || []).length
                        ? item.subcategories.map((sub) => <span className="admin-chip" key={sub}>{sub}</span>)
                        : <span className="admin-cell-subtitle">—</span>}
                    </td>
                    <td><strong>{sharedProducts.filter((p) => p.category === item.name).length}</strong></td>
                    <td>
                      <span className={`admin-pill ${item.active === false ? "is-cancelled" : "is-active"}`}>
                        {item.active === false ? "Hidden" : "Active"}
                      </span>
                    </td>
                    <td>
                      <div className="admin-row-buttons">
                        <button className="admin-small-button" type="button" onClick={() => beginEdit(item)}>Edit</button>
                        {!item.virtual && (
                          <button className="admin-small-button is-danger" type="button" onClick={() => removeRecord(item)}>Delete</button>
                        )}
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </section>
      )}

      {/* DISCOUNTS & COUPONS */}
      {!loading && module === "discounts" && (
        <>
          <div className="admin-tabs">
            <button className={discountTab === "coupons" ? "is-active" : ""} type="button" onClick={() => setDiscountTab("coupons")}>
              Coupon Codes ({records.length})
            </button>
            <button className={discountTab === "personal" ? "is-active" : ""} type="button" onClick={() => setDiscountTab("personal")}>
              Customer-Specific Discounts ({sharedPersonalDiscounts.length})
            </button>
          </div>

          {discountTab === "coupons" ? (
            <section className="admin-panel">
              <div className="admin-panel-heading">
                <div>
                  <h2>Coupon Codes &amp; Promotions</h2>
                  <p>All coupon eligibility, expiry, usage caps, and first-order rules are validated on the backend.</p>
                </div>
                <button className="admin-primary-button" type="button" onClick={() => beginEdit()}>
                  + Create Coupon
                </button>
              </div>
              {records.length ? (
                <div className="admin-table-wrap">
                  <table className="admin-table admin-enterprise-table">
                    <thead>
                      <tr><th>CODE</th><th>DISCOUNT</th><th>MIN ORDER</th><th>USAGE</th><th>VALIDITY</th><th>STATUS</th><th>ACTIONS</th></tr>
                    </thead>
                    <tbody>
                      {records.map((item) => (
                        <tr key={item.recordKey}>
                          <td>
                            <strong>{item.code}</strong>
                            {item.firstOrderOnly && <small className="admin-cell-subtitle">First order only</small>}
                          </td>
                          <td>{item.discountType === "fixed" ? formatPrice(item.discountValue) : `${item.discountValue}%`}</td>
                          <td>{formatPrice(item.minimumOrderAmount || 0)}</td>
                          <td>{item.usedCount || 0}{item.usageLimit ? ` / ${item.usageLimit}` : " / unlimited"}</td>
                          <td>{item.startsAt || "Now"} – {item.expiresAt || "No expiry"}</td>
                          <td><span className={`admin-pill ${item.active === false ? "is-cancelled" : "is-active"}`}>{item.active === false ? "Inactive" : "Active"}</span></td>
                          <td>
                            <div className="admin-row-buttons">
                              <button className="admin-small-button" type="button" onClick={() => beginEdit(item)}>Edit</button>
                              <button className="admin-small-button is-danger" type="button" onClick={() => removeRecord(item)}>Delete</button>
                            </div>
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              ) : (
                <div className="admin-empty-cta">
                  <strong>No coupons created yet</strong>
                  <p>Create percentage, fixed, or first-order promo codes.</p>
                  <button className="admin-primary-button" type="button" onClick={() => beginEdit()}>Create Coupon</button>
                </div>
              )}
            </section>
          ) : (
            <section className="admin-panel">
              <div className="admin-panel-heading">
                <div>
                  <h2>Customer-Specific Discounts ({sharedPersonalDiscounts.length})</h2>
                  <p>Assign percentage or fixed special offers directly to selected customer accounts.</p>
                </div>
                <button className="admin-primary-button" type="button" onClick={() => onOpenPersonalDiscountModal?.(null)}>
                  + Add Personal Discount
                </button>
              </div>
              {sharedPersonalDiscounts.length ? (
                <div className="admin-table-wrap">
                  <table className="admin-table admin-enterprise-table">
                    <thead>
                      <tr><th>CUSTOMER</th><th>OFFER</th><th>DISCOUNT</th><th>CONDITIONS</th><th>STATUS</th><th>REDEMPTION</th><th>ACTIONS</th></tr>
                    </thead>
                    <tbody>
                      {sharedPersonalDiscounts.map((discount) => {
                        const cust = sharedCustomers.find((c) => c.uid === discount.customerUid);
                        const statusLabel = getPersonalDiscountStatus(discount);
                        return (
                          <tr key={discount.discountId}>
                            <td>
                              <strong>{cust?.displayName || cust?.email || "Customer"}</strong>
                              <small className="admin-cell-subtitle">{cust?.phoneNumber || discount.customerUid}</small>
                            </td>
                            <td>{discount.title || "Personal Offer"}</td>
                            <td><strong>{discount.discountType === "fixed" ? formatPrice(discount.discountValue || 0) : `${discount.discountValue ?? discount.percent ?? 0}%`}</strong></td>
                            <td>
                              {Number(discount.minimumOrderAmount || 0) > 0 ? `Min ${formatPrice(discount.minimumOrderAmount)}` : "No minimum"}
                              {discount.expiresAt && <small className="admin-cell-subtitle">Exp: {discount.expiresAt}</small>}
                            </td>
                            <td><span className={`admin-pill ${statusLabel === "active" ? "is-active" : "is-cancelled"}`}>{statusLabel}</span></td>
                            <td>
                              {discount.consumedByOrderId || discount.reservedByOrderId
                                ? `#${String(discount.consumedByOrderId || discount.reservedByOrderId).slice(-8)}`
                                : "—"}
                            </td>
                            <td>
                              <div className="admin-row-buttons">
                                <button className="admin-small-button" type="button" disabled={discount.deleted} onClick={() => onOpenPersonalDiscountModal?.(discount)}>Edit</button>
                                <button
                                  className="admin-small-button"
                                  type="button"
                                  disabled={discount.deleted || Boolean(discount.consumedByOrderId) || Boolean(discount.reservedByOrderId)}
                                  onClick={() => onSavePersonalDiscount?.({ ...discount, active: !discount.active })}
                                >
                                  {discount.active ? "Deactivate" : "Activate"}
                                </button>
                                <button
                                  className="admin-small-button is-danger"
                                  type="button"
                                  disabled={discount.deleted || Boolean(discount.reservedByOrderId)}
                                  onClick={() => onDeletePersonalDiscount?.(discount)}
                                >
                                  Delete
                                </button>
                              </div>
                            </td>
                          </tr>
                        );
                      })}
                    </tbody>
                  </table>
                </div>
              ) : (
                <div className="admin-empty-cta">
                  <strong>No personal customer discounts yet</strong>
                  <p>Reward loyal customers with exclusive offers.</p>
                  <button className="admin-primary-button" type="button" onClick={() => onOpenPersonalDiscountModal?.(null)}>
                    + Add Personal Discount
                  </button>
                </div>
              )}
            </section>
          )}
        </>
      )}

      {/* SHIPPING & DELIVERY */}
      {!loading && module === "shipping" && (
        <>
          <div className="admin-tabs">
            <button className={shippingTab === "deliveries" ? "is-active" : ""} type="button" onClick={() => setShippingTab("deliveries")}>
              Deliveries &amp; Tracking ({filteredDeliveries.length})
            </button>
            <button className={shippingTab === "methods" ? "is-active" : ""} type="button" onClick={() => setShippingTab("methods")}>
              Shipping Methods &amp; Charges ({shippingMethods.length})
            </button>
            <button className={shippingTab === "addresses" ? "is-active" : ""} type="button" onClick={() => setShippingTab("addresses")}>
              Saved Shipping Addresses ({savedCustomerAddresses.length})
            </button>
          </div>

          {shippingTab === "deliveries" && (
            <section className="admin-panel">
              <div className="admin-panel-heading">
                <div>
                  <h2>Dispatch &amp; Delivery Tracking</h2>
                  <p>Assign couriers, tracking numbers, estimated delivery dates, and update delivery progress.</p>
                </div>
                <select className="admin-filter" value={deliveryFilter} onChange={(e) => setDeliveryFilter(e.target.value)}>
                  <option value="active">Active deliveries</option>
                  <option value="out_for_delivery">Out for delivery</option>
                  <option value="delivered">Delivered</option>
                  <option value="all">All orders</option>
                </select>
              </div>
              {filteredDeliveries.length ? (
                <div className="admin-table-wrap">
                  <table className="admin-table admin-enterprise-table">
                    <thead>
                      <tr>
                        <th>ORDER</th>
                        <th>RECIPIENT &amp; ADDRESS</th>
                        <th>FULFILLMENT / METHOD</th>
                        <th>COURIER &amp; TRACKING</th>
                        <th>EST. DELIVERY</th>
                        <th>STATUS</th>
                        <th>ACTION</th>
                      </tr>
                    </thead>
                    <tbody>
                      {filteredDeliveries.map((order) => {
                        const trk = trackingByOrderId.get(order.id);
                        const status = order.status || "pending_confirmation";
                        return (
                          <tr key={order.id}>
                            <td>
                              <strong>#{String(order.id).slice(-8)}</strong>
                              <small className="admin-cell-subtitle">{formatDate(order.deliveryDate)}</small>
                            </td>
                            <td className="admin-order-address">
                              <strong>{order.customerName || order.name || "Customer"}</strong>
                              <small className="admin-cell-subtitle">{order.address || "Counter Pickup"}</small>
                            </td>
                            <td>
                              <strong>{order.fulfillment || "Pickup"}</strong>
                              <small className="admin-cell-subtitle">{order.shippingMethod || "Standard · Free"}</small>
                            </td>
                            <td>
                              {trk ? (
                                <>
                                  <strong>{trk.courier}</strong>
                                  <small className="admin-cell-subtitle">{trk.trackingNumber || "Assigned"}</small>
                                </>
                              ) : (
                                <span className="admin-cell-subtitle">Not assigned</span>
                              )}
                            </td>
                            <td>{formatDate(trk?.estimatedDelivery || order.deliveryDate)}</td>
                            <td><span className={`admin-pill is-${status}`}>{formatStatusLabel(status)}</span></td>
                            <td>
                              <div className="admin-row-buttons">
                                <button className="admin-small-button" type="button" onClick={() => setTrackingOrder(order)}>
                                  Update Tracking
                                </button>
                                <button className="admin-small-button" type="button" onClick={() => sendOrderWhatsAppReminder(order)}>
                                  WhatsApp Reminder
                                </button>
                              </div>
                            </td>
                          </tr>
                        );
                      })}
                    </tbody>
                  </table>
                </div>
              ) : (
                <div className="admin-empty">No deliveries match this view.</div>
              )}
            </section>
          )}

          {shippingTab === "methods" && (
            <section className="admin-panel">
              <div className="admin-panel-heading">
                <div>
                  <h2>Shipping Methods &amp; Charges ({shippingMethods.length})</h2>
                  <p>Configure delivery methods, shipping charges, and free-shipping thresholds.</p>
                </div>
                <button className="admin-primary-button" type="button" onClick={() => beginEdit()}>
                  + Add Method
                </button>
              </div>
              {shippingMethods.length ? (
                <div className="admin-table-wrap">
                  <table className="admin-table admin-enterprise-table">
                    <thead>
                      <tr><th>METHOD</th><th>DESCRIPTION</th><th>CHARGE</th><th>FREE SHIPPING FROM</th><th>ESTIMATE</th><th>STATUS</th><th>ACTIONS</th></tr>
                    </thead>
                    <tbody>
                      {shippingMethods.map((item) => (
                        <tr key={item.recordKey}>
                          <td><strong>{item.name}</strong></td>
                          <td>{item.description || "—"}</td>
                          <td>{formatPrice(item.charge || 0)}</td>
                          <td>{item.freeShippingThreshold ? formatPrice(item.freeShippingThreshold) : "—"}</td>
                          <td>{item.deliveryEstimate || "—"}</td>
                          <td><span className={`admin-pill ${item.active === false ? "is-cancelled" : "is-active"}`}>{item.active === false ? "Inactive" : "Active"}</span></td>
                          <td>
                            <div className="admin-row-buttons">
                              <button className="admin-small-button" type="button" onClick={() => beginEdit(item)}>Edit</button>
                              <button className="admin-small-button is-danger" type="button" onClick={() => removeRecord(item)}>Delete</button>
                            </div>
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              ) : (
                <div className="admin-empty-cta">
                  <strong>No shipping methods configured yet</strong>
                  <p>Add standard, express, or local rider delivery options.</p>
                  <button className="admin-primary-button" type="button" onClick={() => beginEdit()}>+ Add Method</button>
                </div>
              )}
            </section>
          )}

          {shippingTab === "addresses" && (
            <section className="admin-panel">
              <div className="admin-panel-heading">
                <div>
                  <h2>Saved Shipping Addresses ({savedCustomerAddresses.length})</h2>
                  <p>Customer delivery addresses saved across accounts.</p>
                </div>
              </div>
              <div className="admin-table-toolbar">
                <input
                  className="admin-search"
                  placeholder="Search recipient, city, phone..."
                  value={addressSearch}
                  onChange={(e) => setAddressSearch(e.target.value)}
                />
              </div>
              {savedCustomerAddresses.length ? (
                <div className="admin-table-wrap">
                  <table className="admin-table admin-enterprise-table">
                    <thead>
                      <tr><th>CUSTOMER</th><th>LABEL</th><th>RECIPIENT</th><th>PHONE</th><th>ADDRESS</th></tr>
                    </thead>
                    <tbody>
                      {savedCustomerAddresses.map((addr) => (
                        <tr key={addr.id}>
                          <td><strong>{addr.customerName}</strong></td>
                          <td><span className="admin-chip">{addr.label}</span></td>
                          <td>{addr.recipient}</td>
                          <td>{addr.phone}</td>
                          <td className="admin-order-address">{addr.address}</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              ) : (
                <div className="admin-empty">No saved shipping addresses found.</div>
              )}
            </section>
          )}

          {trackingOrder && (
            <TrackingUpdateModal
              order={trackingOrder}
              currentTracking={trackingByOrderId.get(trackingOrder.id)}
              saving={saving}
              onClose={() => setTrackingOrder(null)}
              onSave={saveTracking}
            />
          )}
        </>
      )}

      {/* REPORTS & ANALYTICS */}
      {!loading && module === "reports" && (
        <>
          <div className="admin-kpi-grid">
            <ModuleMetric
              label="Period Revenue"
              value={formatPrice(reportStats.periodRevenue)}
              note={`${reportStats.activeCount} active orders`}
              icon="rupee"
              tone="maroon"
            />
            <ModuleMetric
              label="Collected Payments"
              value={formatPrice(reportStats.collected)}
              note="Confirmed collected"
              icon="check"
              tone="green"
            />
            <ModuleMetric
              label="Average Order Value"
              value={formatPrice(reportStats.aov)}
              note="In selected date range"
              icon="trend"
              tone="blue"
            />
            <ModuleMetric
              label="Cancelled / Refunded"
              value={reportStats.cancelledCount}
              note={`${formatPrice(reportStats.discountsGiven)} total discounts`}
              icon="alert"
              tone="maroon"
            />
          </div>

          <section className="admin-panel">
            <div className="admin-panel-heading">
              <div>
                <h2>Business Reports &amp; Analytics</h2>
                <p>Daily, weekly, monthly, and yearly reports across sales, orders, products, inventory, customers, and discounts.</p>
              </div>
              <div className="admin-row-buttons">
                <button className="admin-secondary-button" type="button" onClick={() => window.print()}>
                  Print / PDF
                </button>
                <button
                  className="admin-primary-button"
                  type="button"
                  onClick={() =>
                    exportCsv("mekala-business-report.csv", [
                      ["Date", "Orders", "Gross Revenue", "Discounts Given"],
                      ...reportStats.dailyRows.map((row) => [row.date, row.orders, row.revenue, row.discounts]),
                    ])
                  }
                >
                  ↓ Export CSV
                </button>
              </div>
            </div>

            <div className="admin-table-toolbar">
              <select className="admin-filter" value={reportType} onChange={(e) => setReportType(e.target.value)}>
                <option value="sales">Sales &amp; Revenue Report</option>
                <option value="products">Product Performance</option>
                <option value="categories">Category Revenue</option>
                <option value="status">Order Status Breakdown</option>
              </select>
              <select className="admin-filter" value={reportRange} onChange={(e) => setReportRange(e.target.value)}>
                <option value="7d">Last 7 Days</option>
                <option value="30d">Last 30 Days (Monthly)</option>
                <option value="90d">Last 90 Days</option>
                <option value="365d">This Year</option>
                <option value="all">All Time</option>
              </select>
              <input className="admin-filter admin-date-filter" type="date" aria-label="Report start date" value={reportFrom} onChange={(e) => setReportFrom(e.target.value)} />
              <input className="admin-filter admin-date-filter" type="date" aria-label="Report end date" value={reportTo} onChange={(e) => setReportTo(e.target.value)} />
              {(reportFrom || reportTo) && (
                <button className="admin-secondary-button" type="button" onClick={() => { setReportFrom(""); setReportTo(""); }}>
                  Reset Dates
                </button>
              )}
            </div>

            <div className="admin-chart-body">
              <RevenueAreaChart points={reportStats.chartPoints} height={240} />
            </div>

            {reportType === "sales" && (
              <div className="admin-table-wrap">
                <table className="admin-table admin-enterprise-table">
                  <thead>
                    <tr><th>DATE</th><th>ORDERS</th><th>GROSS REVENUE</th><th>DISCOUNTS GIVEN</th></tr>
                  </thead>
                  <tbody>
                    {reportStats.dailyRows.length ? (
                      reportStats.dailyRows.map((row) => (
                        <tr key={row.date}>
                          <td><strong>{row.date}</strong></td>
                          <td>{row.orders}</td>
                          <td><strong>{formatPrice(row.revenue)}</strong></td>
                          <td>{formatPrice(row.discounts)}</td>
                        </tr>
                      ))
                    ) : (
                      <tr><td colSpan={4} className="admin-empty">No sales data in the selected date range.</td></tr>
                    )}
                  </tbody>
                </table>
              </div>
            )}

            {reportType === "products" && (
              <div className="admin-table-wrap">
                <table className="admin-table admin-enterprise-table">
                  <thead>
                    <tr><th>PRODUCT</th><th>CATEGORY</th><th>UNITS SOLD</th><th>REVENUE</th></tr>
                  </thead>
                  <tbody>
                    {reportStats.productRows.map((row) => (
                      <tr key={row.name}>
                        <td><strong>{row.name}</strong></td>
                        <td>{row.category}</td>
                        <td>{row.units}</td>
                        <td><strong>{formatPrice(row.revenue)}</strong></td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}

            {reportType === "categories" && (
              <div className="admin-table-wrap">
                <table className="admin-table admin-enterprise-table">
                  <thead>
                    <tr><th>CATEGORY</th><th>UNITS SOLD</th><th>REVENUE</th></tr>
                  </thead>
                  <tbody>
                    {reportStats.categoryRows.map((row) => (
                      <tr key={row.category}>
                        <td><strong>{row.category}</strong></td>
                        <td>{row.units}</td>
                        <td><strong>{formatPrice(row.revenue)}</strong></td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}

            {reportType === "status" && (
              <div className="admin-table-wrap">
                <table className="admin-table admin-enterprise-table">
                  <thead>
                    <tr><th>STATUS</th><th>ORDERS</th><th>TOTAL VALUE</th></tr>
                  </thead>
                  <tbody>
                    {reportStats.statusRows.map((row) => (
                      <tr key={row.status}>
                        <td><span className={`admin-pill is-${row.status}`}>{formatStatusLabel(row.status)}</span></td>
                        <td><strong>{row.orders}</strong></td>
                        <td><strong>{formatPrice(row.revenue)}</strong></td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </section>
        </>
      )}

      {/* NOTIFICATIONS */}
      {!loading && module === "notifications" && (
        <div className="admin-panel-stack">
          <section className="admin-panel">
            <div className="admin-panel-heading">
              <div>
                <h2>Send Sunday Offer Notification (Chrome Push with Image)</h2>
                <p>Broadcast a rich Chrome notification with an image to all customers who enabled offer alerts.</p>
              </div>
            </div>
            <form className="admin-broadcast-form" onSubmit={saveBroadcast}>
              <div className="admin-form-grid admin-broadcast-grid">
                <label>
                  Notification Title
                  <input
                    value={broadcastForm.title}
                    maxLength="100"
                    onChange={(e) => setBroadcastForm({ ...broadcastForm, title: e.target.value })}
                    required
                  />
                </label>
                <label>
                  Image URL
                  <input
                    value={broadcastForm.imageUrl}
                    maxLength="300"
                    onChange={(e) => setBroadcastForm({ ...broadcastForm, imageUrl: e.target.value })}
                  />
                </label>
                <label>
                  Click Link
                  <input
                    value={broadcastForm.clickLink}
                    maxLength="120"
                    onChange={(e) => setBroadcastForm({ ...broadcastForm, clickLink: e.target.value })}
                  />
                </label>
                <label className="admin-form-wide">
                  Message
                  <input
                    value={broadcastForm.message}
                    maxLength="500"
                    onChange={(e) => setBroadcastForm({ ...broadcastForm, message: e.target.value })}
                    required
                  />
                </label>
              </div>
              <div className="admin-row-buttons" style={{ marginTop: 14 }}>
                <button className="admin-primary-button" type="submit" disabled={saving}>
                  {saving ? "Sending…" : "Send to All Subscribed Customers"}
                </button>
                <button className="admin-secondary-button" type="button" onClick={() => void testPreviewNotification()}>
                  Test Preview in My Chrome
                </button>
              </div>
            </form>
          </section>

          <section className="admin-panel">
            <div className="admin-panel-heading">
              <div>
                <h2>Admin Notification Center ({unreadNotifCount} unread)</h2>
                <p>Real-time alerts for new orders, registrations, low/out-of-stock items, cancellations, payment failures, and refunds.</p>
              </div>
              <button className="admin-secondary-button" type="button" onClick={() => void markAllRead()} disabled={saving || unreadNotifCount === 0}>
                Mark all as read
              </button>
            </div>
            <div className="admin-table-toolbar">
              <select className="admin-filter" aria-label="Filter notifications" value={notifFilter} onChange={(e) => setNotifFilter(e.target.value)}>
                <option value="all">All alerts ({notificationRows.length})</option>
                <option value="unread">Unread ({unreadNotifCount})</option>
                <option value="orders">Orders</option>
              </select>
            </div>
            {notificationRows.length ? (
              <div className="admin-notification-list">
                {notificationRows.map((item) => (
                  <article className={`admin-notification-item${item.record?.read ? " is-read" : ""}`} key={item.id}>
                    <span className="admin-notification-dot" />
                    <div>
                      <strong>{item.title}</strong>
                      <p>{item.message}</p>
                      <small>{formatDateTime(item.createdAt)}</small>
                    </div>
                    {!item.record?.read && (
                      <button className="admin-small-button" type="button" onClick={() => void markNotificationRead(item)}>
                        Mark read
                      </button>
                    )}
                  </article>
                ))}
              </div>
            ) : (
              <div className="admin-empty-cta">
                <strong>You&apos;re all caught up</strong>
                <p>Store alerts for orders, customers, stock, and payments appear here automatically.</p>
              </div>
            )}
          </section>
        </div>
      )}

      {/* SETTINGS & SECURITY */}
      {!loading && module === "settings" && (
        <>
          <div className="admin-tabs">
            <button className={settingsTab === "store" ? "is-active" : ""} type="button" onClick={() => setSettingsTab("store")}>
              Store &amp; Tax
            </button>
            <button className={settingsTab === "prefs" ? "is-active" : ""} type="button" onClick={() => setSettingsTab("prefs")}>
              Notification Prefs
            </button>
            <button className={settingsTab === "rbac" ? "is-active" : ""} type="button" onClick={() => setSettingsTab("rbac")}>
              Accounts &amp; RBAC
            </button>
            <button className={settingsTab === "logs" ? "is-active" : ""} type="button" onClick={() => setSettingsTab("logs")}>
              Activity Logs ({activityLogs.length})
            </button>
          </div>

          {settingsTab === "store" && (
            <section className="admin-panel">
              <div className="admin-panel-heading">
                <div>
                  <h2>Store Information, Currency &amp; Tax</h2>
                  <p>Displayed on invoices, checkout, and storefront branding.</p>
                </div>
                <button className="admin-primary-button" type="submit" form="admin-settings-form" disabled={saving}>
                  {saving ? "Saving…" : "Save Settings"}
                </button>
              </div>

              <form id="admin-settings-form" className="admin-settings-form" onSubmit={saveRecord}>
                <div className="admin-form-grid">
                  <label>
                    Store Name
                    <input value={form.storeName || ""} maxLength="80" onChange={(e) => setForm({ ...form, storeName: e.target.value })} required />
                  </label>
                  <label>
                    Tagline
                    <input value={form.tagline || ""} maxLength="120" onChange={(e) => setForm({ ...form, tagline: e.target.value })} />
                  </label>
                  <label>
                    Support Phone
                    <input value={form.supportPhone || ""} maxLength="32" onChange={(e) => setForm({ ...form, supportPhone: e.target.value })} />
                  </label>
                  <label>
                    Support Email
                    <input type="email" value={form.supportEmail || ""} maxLength="254" onChange={(e) => setForm({ ...form, supportEmail: e.target.value })} />
                  </label>
                  <label>
                    GSTIN / Tax Registration
                    <input value={form.taxRegistration || ""} placeholder="Optional" maxLength="64" onChange={(e) => setForm({ ...form, taxRegistration: e.target.value })} />
                  </label>
                  <label>
                    Store Currency
                    <select value={form.currency || "INR (₹) — Indian Rupee"} onChange={(e) => setForm({ ...form, currency: e.target.value })}>
                      <option>INR (₹) — Indian Rupee</option>
                    </select>
                  </label>
                  <label className="admin-form-wide">
                    Store Address
                    <textarea rows="2" value={form.address || ""} maxLength="500" onChange={(e) => setForm({ ...form, address: e.target.value })} />
                  </label>
                  <div className="admin-form-wide">
                    <span className="admin-field-label">Store Logo</span>
                    <div className="admin-logo-upload-box">
                      <div className="admin-logo-upload-row">
                        <label className="admin-secondary-button admin-upload-btn">
                          ↑ Upload image
                          <input type="file" accept="image/*" hidden onChange={handleLogoUpload} />
                        </label>
                        <input
                          value={form.logoUrl || ""}
                          maxLength="500"
                          onChange={(e) => setForm({ ...form, logoUrl: e.target.value })}
                          placeholder="/mekala-logo.png"
                        />
                      </div>
                      {form.logoUrl && (
                        <div className="admin-logo-thumb">
                          <img src={form.logoUrl} alt="Store logo preview" />
                        </div>
                      )}
                    </div>
                  </div>
                  <label className="admin-form-wide admin-setting-toggle">
                    <input type="checkbox" checked={Boolean(form.taxEnabled)} onChange={(e) => setForm({ ...form, taxEnabled: e.target.checked })} />
                    Enable tax calculation on checkout &amp; invoices
                  </label>
                  <label>
                    Tax Label
                    <input value={form.taxLabel || "GST"} maxLength="32" onChange={(e) => setForm({ ...form, taxLabel: e.target.value })} />
                  </label>
                  <label>
                    Tax Rate (%)
                    <input type="number" min="0" max="100" step="0.01" value={form.taxRate ?? 0} onChange={(e) => setForm({ ...form, taxRate: e.target.value })} />
                  </label>
                  <label>
                    Default Shipping Charge (₹)
                    <input type="number" min="0" step="0.01" value={form.defaultShippingCharge ?? 0} onChange={(e) => setForm({ ...form, defaultShippingCharge: e.target.value })} />
                  </label>
                  <label>
                    Free Shipping Threshold (₹)
                    <input type="number" min="0" step="0.01" value={form.freeShippingThreshold ?? 1000} onChange={(e) => setForm({ ...form, freeShippingThreshold: e.target.value })} />
                  </label>
                </div>
              </form>
            </section>
          )}

          {settingsTab === "prefs" && (
            <section className="admin-panel">
              <div className="admin-panel-heading">
                <div>
                  <h2>Notification Preferences</h2>
                  <p>Choose which operational alerts trigger highlights in your Admin Notification Center.</p>
                </div>
                <button className="admin-primary-button" type="button" disabled={saving} onClick={saveRecord}>
                  {saving ? "Saving…" : "Save Preferences"}
                </button>
              </div>
              <div className="admin-settings-form">
                <label className="admin-setting-toggle">
                  <input type="checkbox" checked={Boolean(form.newOrderAlerts)} onChange={(e) => setForm({ ...form, newOrderAlerts: e.target.checked })} />
                  New order placement alerts
                </label>
                <label className="admin-setting-toggle">
                  <input type="checkbox" checked={Boolean(form.lowStockAlerts)} onChange={(e) => setForm({ ...form, lowStockAlerts: e.target.checked })} />
                  Low-stock &amp; out-of-stock threshold alerts
                </label>
                <label className="admin-setting-toggle">
                  <input type="checkbox" checked={Boolean(form.paymentFailureAlerts)} onChange={(e) => setForm({ ...form, paymentFailureAlerts: e.target.checked })} />
                  Payment verification &amp; failure alerts
                </label>
                <label className="admin-setting-toggle">
                  <input type="checkbox" checked={Boolean(form.adminRequestAlerts)} onChange={(e) => setForm({ ...form, adminRequestAlerts: e.target.checked })} />
                  Staff admin access request alerts
                </label>
              </div>
            </section>
          )}

          {settingsTab === "rbac" && (
            <div className="admin-panel-stack">
              <section className="admin-access-panel">
                <div>
                  <p className="admin-eyebrow">TEAM ACCESS &amp; RBAC</p>
                  <h2>Grant Administrator Access</h2>
                  <p>Promote an existing Appwrite user account by email so they can manage orders, catalog, and settings.</p>
                </div>
                <form
                  className="admin-access-form"
                  onSubmit={async (e) => {
                    e.preventDefault();
                    if (!grantEmail.trim()) return;
                    setGrantingEmail(true);
                    setError("");
                    try {
                      await onGrantAdmin?.(grantEmail);
                      setGrantEmail("");
                    } catch (err) {
                      setError(getAdminActionErrorMessage(err, "Could not grant admin access."));
                    } finally {
                      setGrantingEmail(false);
                    }
                  }}
                >
                  <label htmlFor="grant-admin-email">Staff email address</label>
                  <div>
                    <input
                      id="grant-admin-email"
                      type="email"
                      placeholder="staff@example.com"
                      value={grantEmail}
                      onChange={(e) => setGrantEmail(e.target.value)}
                      required
                    />
                    <button className="admin-primary-button" type="submit" disabled={grantingEmail}>
                      {grantingEmail ? "Granting…" : "Grant Admin"}
                    </button>
                  </div>
                </form>
              </section>

              <section className="admin-panel">
                <div className="admin-panel-heading">
                  <div>
                    <h2>Admin Access Requests ({sharedAdminRequests.length})</h2>
                    <p>Approve or reject pending staff access requests.</p>
                  </div>
                </div>
                {sharedAdminRequests.length ? (
                  <div className="admin-table-wrap">
                    <table className="admin-table admin-enterprise-table">
                      <thead>
                        <tr><th>NAME</th><th>EMAIL</th><th>REQUESTED</th><th>STATUS</th><th>ACTIONS</th></tr>
                      </thead>
                      <tbody>
                        {sharedAdminRequests.map((req) => {
                          const status = req.status || "pending";
                          const busy = processingRequestUid === req.uid;
                          return (
                            <tr key={req.uid}>
                              <td><strong>{req.name || "Applicant"}</strong></td>
                              <td>{req.email}</td>
                              <td>{formatDate(req.createdAt)}</td>
                              <td><span className={`admin-pill ${status === "approved" ? "is-active" : status === "rejected" ? "is-cancelled" : "is-preparing"}`}>{status}</span></td>
                              <td>
                                <div className="admin-row-buttons">
                                  <button
                                    className="admin-small-button"
                                    type="button"
                                    disabled={busy || status === "approved" || !req.email}
                                    onClick={async () => {
                                      setProcessingRequestUid(req.uid);
                                      try { await onApproveAdmin?.(req.email, req.uid); } finally { setProcessingRequestUid(""); }
                                    }}
                                  >
                                    {busy ? "Updating…" : status === "approved" ? "Approved" : "Approve"}
                                  </button>
                                  <button
                                    className="admin-small-button is-danger"
                                    type="button"
                                    disabled={busy || status === "approved" || status === "rejected"}
                                    onClick={async () => {
                                      setProcessingRequestUid(req.uid);
                                      try { await onRejectAdmin?.(req); } finally { setProcessingRequestUid(""); }
                                    }}
                                  >
                                    Reject
                                  </button>
                                </div>
                              </td>
                            </tr>
                          );
                        })}
                      </tbody>
                    </table>
                  </div>
                ) : (
                  <div className="admin-empty">No admin access requests found.</div>
                )}
              </section>
            </div>
          )}

          {settingsTab === "logs" && (
            <section className="admin-panel">
              <div className="admin-panel-heading">
                <div>
                  <h2>Activity Logs ({activityLogs.length})</h2>
                  <p>Recent order lifecycle transitions and operational events.</p>
                </div>
              </div>
              {activityLogs.length ? (
                <div className="admin-table-wrap">
                  <table className="admin-table admin-enterprise-table">
                    <thead>
                      <tr><th>TIMESTAMP</th><th>EVENT</th><th>DETAILS</th></tr>
                    </thead>
                    <tbody>
                      {activityLogs.map((log) => (
                        <tr key={log.id}>
                          <td>{formatDateTime(log.time)}</td>
                          <td><strong>{log.action}</strong></td>
                          <td>{log.detail}</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              ) : (
                <div className="admin-empty">No activity logs recorded yet.</div>
              )}
            </section>
          )}
        </>
      )}

      {/* Modal Editor for Categories / Coupons / Shipping Methods */}
      {editing !== null && ["categories", "discounts", "shipping"].includes(module) && (
        <div className="admin-modal-overlay" onMouseDown={(e) => { if (e.target === e.currentTarget && !saving) setEditing(null); }}>
          <form className="admin-product-form" onSubmit={saveRecord} role="dialog" aria-modal="true">
            <div className="admin-form-heading">
              <div>
                <p className="admin-eyebrow">
                  {module === "categories" ? "CATALOG ORGANIZATION" : module === "discounts" ? "PROMOTION" : "FULFILLMENT"}
                </p>
                <h3>
                  {editing?.name || editing?.code
                    ? module === "categories"
                      ? "Edit Category"
                      : module === "discounts"
                        ? "Edit Coupon"
                        : "Edit Shipping Method"
                    : module === "categories"
                      ? "Add Category"
                      : module === "discounts"
                        ? "Create Coupon"
                        : "Add Shipping Method"}
                </h3>
              </div>
              <button className="admin-icon-button" type="button" onClick={() => setEditing(null)} disabled={saving} aria-label="Close">×</button>
            </div>

            {module === "categories" && (
              <div className="admin-form-grid">
                <label>Category Name<input value={form.name || ""} maxLength="60" onChange={(e) => setForm({ ...form, name: e.target.value })} required /></label>
                <label>
                  Status
                  <select value={form.active === false ? "inactive" : "active"} onChange={(e) => setForm({ ...form, active: e.target.value === "active" })}>
                    <option value="active">Active</option>
                    <option value="inactive">Hidden</option>
                  </select>
                </label>
                <label className="admin-form-wide">Description<textarea value={form.description || ""} maxLength="300" onChange={(e) => setForm({ ...form, description: e.target.value })} /></label>
                <label className="admin-form-wide">Subcategories (comma separated)<input value={form.subcategories || ""} maxLength="500" onChange={(e) => setForm({ ...form, subcategories: e.target.value })} placeholder="Curry Cut, Boneless, Biryani Cut" /></label>
              </div>
            )}

            {module === "discounts" && (
              <div className="admin-form-grid">
                <label>Coupon Code<input value={form.code || ""} maxLength="32" onChange={(e) => setForm({ ...form, code: e.target.value.toUpperCase() })} required /></label>
                <label>
                  Discount Type
                  <select value={form.discountType} onChange={(e) => setForm({ ...form, discountType: e.target.value })}>
                    <option value="percentage">Percentage (%)</option>
                    <option value="fixed">Fixed amount (₹)</option>
                  </select>
                </label>
                <label>Discount Value<input type="number" min="1" max={form.discountType === "percentage" ? "90" : "10000000"} value={form.discountValue} onChange={(e) => setForm({ ...form, discountValue: e.target.value })} required /></label>
                <label>Minimum Order (₹)<input type="number" min="0" value={form.minimumOrderAmount} onChange={(e) => setForm({ ...form, minimumOrderAmount: e.target.value })} /></label>
                <label>Maximum Discount (₹)<input type="number" min="0" value={form.maximumDiscountAmount} onChange={(e) => setForm({ ...form, maximumDiscountAmount: e.target.value })} /></label>
                <label>Usage Limit (0 = unlimited)<input type="number" min="0" step="1" value={form.usageLimit} onChange={(e) => setForm({ ...form, usageLimit: e.target.value })} /></label>
                <label>Start Date<input type="date" value={form.startsAt} onChange={(e) => setForm({ ...form, startsAt: e.target.value })} /></label>
                <label>Expiry Date<input type="date" value={form.expiresAt} onChange={(e) => setForm({ ...form, expiresAt: e.target.value })} /></label>
                <label>
                  Status
                  <select value={form.active ? "active" : "inactive"} onChange={(e) => setForm({ ...form, active: e.target.value === "active" })}>
                    <option value="active">Active</option>
                    <option value="inactive">Inactive</option>
                  </select>
                </label>
                <label>
                  Eligibility
                  <select value={form.firstOrderOnly ? "first" : "all"} onChange={(e) => setForm({ ...form, firstOrderOnly: e.target.value === "first" })}>
                    <option value="all">All customers</option>
                    <option value="first">First order only</option>
                  </select>
                </label>
              </div>
            )}

            {module === "shipping" && (
              <div className="admin-form-grid">
                <label>Method Name<input value={form.name || ""} maxLength="60" onChange={(e) => setForm({ ...form, name: e.target.value })} required /></label>
                <label>Delivery Estimate<input value={form.deliveryEstimate || ""} maxLength="60" onChange={(e) => setForm({ ...form, deliveryEstimate: e.target.value })} /></label>
                <label>Shipping Charge (₹)<input type="number" min="0" value={form.charge} onChange={(e) => setForm({ ...form, charge: e.target.value })} /></label>
                <label>Free Shipping Threshold (₹)<input type="number" min="0" value={form.freeShippingThreshold} onChange={(e) => setForm({ ...form, freeShippingThreshold: e.target.value })} /></label>
                <label>
                  Status
                  <select value={form.active ? "active" : "inactive"} onChange={(e) => setForm({ ...form, active: e.target.value === "active" })}>
                    <option value="active">Active</option>
                    <option value="inactive">Inactive</option>
                  </select>
                </label>
                <label className="admin-form-wide">Description<textarea value={form.description || ""} maxLength="300" onChange={(e) => setForm({ ...form, description: e.target.value })} /></label>
              </div>
            )}

            <div className="admin-form-actions">
              <button className="admin-secondary-button" type="button" onClick={() => setEditing(null)} disabled={saving}>Cancel</button>
              <button className="admin-primary-button" type="submit" disabled={saving}>{saving ? "Saving…" : "Save Changes"}</button>
            </div>
          </form>
        </div>
      )}
    </>
  );
}
