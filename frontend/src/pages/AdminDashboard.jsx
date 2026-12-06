import { useEffect, useState } from "react";
import AdminLayout from "../layouts/AdminLayout.jsx";
import { getOrderTitle } from "../components/OrderProgress.jsx";
import { useAdminAuth } from "../hooks/useAdminAuth.js";
import {
  deleteAdminProduct,
  deletePersonalDiscount,
  getAdminActionErrorMessage,
  getAdminDashboard,
  listAdminCustomers,
  listAdminOrders,
  listAdminProducts,
  saveAdminProduct,
  savePersonalDiscount,
  updateAdminOrderStatus,
  updateAdminOrderPayment,
  verifyAdmin,
} from "../services/adminService.js";
import { signInAdmin, signOutAdmin } from "../services/adminAuthService.js";
import { formatPrice } from "../utils/formatPrice.js";

const sections = {
  "/admin": "overview",
  "/admin/orders": "orders",
  "/admin/products": "products",
  "/admin/customers": "customers",
};
const orderStatuses = [
  ["pending_confirmation", "Pending confirmation"],
  ["confirmed", "Confirmed"],
  ["preparing", "Preparing"],
  ["ready", "Ready"],
  ["out_for_delivery", "Out for delivery"],
  ["delivered", "Delivered"],
  ["completed", "Completed"],
  ["cancelled", "Cancelled"],
];

const allowedOrderStatuses = {
  pending_confirmation: ["pending_confirmation", "confirmed", "cancelled"],
  pending: ["pending", "confirmed", "cancelled"],
  confirmed: ["confirmed", "preparing", "cancelled"],
  preparing: ["preparing", "ready", "cancelled"],
  ready: ["ready", "out_for_delivery", "cancelled"],
  out_for_delivery: ["out_for_delivery", "delivered", "cancelled"],
  delivered: ["delivered", "completed"],
  completed: ["completed"],
  cancelled: ["cancelled"],
};

function formatDate(value) {
  if (!value) return "—";
  const date = new Date(typeof value?.toDate === "function" ? value.toDate() : value);
  return Number.isNaN(date.getTime()) ? "—" : date.toLocaleDateString();
}

function getPersonalDiscountStatus(discount) {
  if (discount.consumedByOrderId || discount.status === "used") return "used";
  if (discount.reservedByOrderId) return "payment pending";
  const today = new Intl.DateTimeFormat("en-CA", {
    timeZone: "Asia/Kolkata",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).format(new Date());
  if (discount.status === "expired" || (discount.expiresAt && discount.expiresAt < today)) return "expired";
  if (discount.deleted || discount.active === false || discount.status === "inactive"
    || (discount.startsAt && discount.startsAt > today)) return "inactive";
  return "active";
}

function MetricCard({ label, value, note }) {
  return (
    <article className="admin-metric">
      <p>{label}</p>
      <strong>{value ?? "—"}</strong>
      <span>{note}</span>
    </article>
  );
}

function OrdersTable({ orders, onStatusChange, onPaymentStatusChange, updatingOrderId }) {
  if (!orders?.length) return <div className="admin-empty">No orders have been placed yet.</div>;
  return (
    <div className="admin-table-wrap">
      <table className="admin-table">
        <thead><tr><th>Order</th><th>Customer</th><th>Phone</th><th>Order date</th><th>Delivery date</th><th>Items · kg</th><th>Address</th><th>Total</th><th>Status &amp; actions</th></tr></thead>
        <tbody>
          {orders.map((order) => (
            <tr key={order.id}>
              <td className="admin-order-name"><strong>{getOrderTitle(order)}</strong><small className="admin-cell-subtitle">#{order.id.slice(-8)}</small><span className={`admin-status is-${order.status || "pending_confirmation"}`}>{(order.status || "Pending confirmation").replace(/_/g, " ")}</span></td>
              <td>{order.customerName || order.name || order.email || "Customer"}{order.email && <small className="admin-cell-subtitle">{order.email}</small>}</td>
              <td>{order.phone || order.phoneNumber || "—"}</td>
              <td>{formatDate(order.createdAt)}</td>
              <td>{formatDate(order.deliveryDate)}</td>
              <td className="admin-order-items">
                {order.items?.length
                  ? order.items.map((item, index) => (
                    <span key={`${item.id || item.name}-${index}`}>
                      {item.name || "Product"} · {item.weight || item.kgs || "Weight not recorded"} × {item.quantity || 1}
                    </span>
                  ))
                  : "No item details"}
              </td>
              <td className="admin-order-address">{order.address || "—"}<small className="admin-cell-subtitle">{order.fulfillment || "Pickup"}</small></td>
              <td>{formatPrice(order.total || 0)}</td>
              <td>
                <div className="admin-order-actions">
                  <select
                    className="admin-select"
                    aria-label={`Status for order ${order.id}`}
                    value={order.status || "pending_confirmation"}
                    disabled={updatingOrderId === order.id || ["completed", "cancelled"].includes(order.status)}
                    onChange={(event) => onStatusChange(order.id, event.target.value)}
                  >
                    {(allowedOrderStatuses[order.status || "pending_confirmation"] || ["pending_confirmation", "confirmed", "cancelled"]).map((value) => {
                      const label = orderStatuses.find(([statusValue]) => statusValue === value)?.[1] || value.replace(/_/g, " ");
                      return <option key={value} value={value}>{label}</option>;
                    })}
                    {!orderStatuses.some(([value]) => value === order.status)
                      && <option value={order.status}>{order.status.replace(/_/g, " ")}</option>}
                  </select>
                  <button className="admin-small-button" type="button" disabled={updatingOrderId === order.id || order.status !== "out_for_delivery"} onClick={() => onStatusChange(order.id, "delivered")}>Mark delivered</button>
                  <button className="admin-small-button" type="button" disabled={updatingOrderId === order.id || order.status !== "delivered"} onClick={() => onStatusChange(order.id, "completed")}>Complete order</button>
                  <button className="admin-small-button is-danger" type="button" disabled={updatingOrderId === order.id || ["completed", "cancelled", "delivered", "out_for_delivery"].includes(order.status)} onClick={() => onStatusChange(order.id, "cancelled")}>Cancel</button>
                  <select
                    className="admin-select admin-payment-select"
                    aria-label={`Payment status for order ${order.id}`}
                    value={order.paymentStatus || "due"}
                    disabled={updatingOrderId === order.id}
                    onChange={(event) => onPaymentStatusChange(order.id, order.status || "pending_confirmation", event.target.value)}
                  >
                    <option value="due">Payment due</option>
                    <option value="pending">UPI verification pending</option>
                    <option value="collected">Payment collected</option>
                    <option value="failed">Payment failed</option>
                    <option value="refunded">Refunded</option>
                  </select>
                </div>
              </td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

function ProductsTable({ products, onEdit, onDelete, deletingProductId }) {
  if (!products?.length) return <div className="admin-empty">No products are available.</div>;
  return (
    <div className="admin-table-wrap">
      <table className="admin-table">
        <thead><tr><th>Product</th><th>Category</th><th>Weight</th><th>Selling price</th><th>Original price</th><th>Actions</th></tr></thead>
        <tbody>
          {products.map((product) => (
            <tr key={product.id}>
              <td><div className="admin-product-cell"><img src={product.image} alt="" /><strong>{product.name}</strong></div></td>
              <td>{product.category}</td><td>{product.weight}</td><td>{formatPrice(product.price)}</td>
              <td>{product.originalPrice ? formatPrice(product.originalPrice) : "—"}</td>
              <td><div className="admin-product-actions"><button className="admin-small-button" type="button" onClick={() => onEdit(product)}>Edit</button><button className="admin-small-button is-danger" type="button" disabled={deletingProductId === product.id} onClick={() => onDelete(product)}>{deletingProductId === product.id ? "Deleting…" : "Delete"}</button></div></td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

function AdminRequestsTable({ requests }) {
  if (!requests?.length) return <div className="admin-empty">No admin access requests found.</div>;
  return (
    <div className="admin-table-wrap">
      <table className="admin-table">
        <thead><tr><th>Name</th><th>Email</th><th>Requested</th><th>Status</th></tr></thead>
        <tbody>
          {requests.map((request) => (
            <tr key={request.uid}>
              <td><strong>{request.name}</strong></td>
              <td>{request.email}</td>
              <td>{formatDate(request.createdAt?.toDate?.() || request.createdAt)}</td>
              <td>{request.status}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

function PersonalDiscountEditor({ customers, discount, onClose, onSave }) {
  const [saving, setSaving] = useState(false);
  const [formError, setFormError] = useState("");
  const [form, setForm] = useState(() => ({
    discountId: discount?.discountId || "",
    customerUid: discount?.customerUid || "",
    title: discount?.title || "",
    description: discount?.description || "",
    discountType: discount?.discountType || "percentage",
    discountValue: discount?.discountValue ?? discount?.percent ?? 10,
    minimumOrderAmount: discount?.minimumOrderAmount ?? 0,
    maximumDiscountAmount: discount?.maximumDiscountAmount ?? 0,
    startsAt: discount?.startsAt || "",
    active: discount?.active !== false,
    expiresAt: discount?.expiresAt || "",
  }));

  return (
    <div className="admin-modal-overlay" onMouseDown={(event) => { if (event.target === event.currentTarget && !saving) onClose(); }}>
      <form className="admin-product-form" onSubmit={async (event) => {
        event.preventDefault();
        setSaving(true);
        setFormError("");
        try {
          await onSave(form);
        } catch (error) {
          setFormError(error?.message || "Could not save the discount.");
        } finally {
          setSaving(false);
        }
      }} role="dialog" aria-modal="true" aria-labelledby="personal-discount-title">
        <div className="admin-form-heading">
          <div><p className="admin-eyebrow">SELECTED CUSTOMER SPECIAL</p><h3 id="personal-discount-title">{discount ? "Edit personal discount" : "Add personal discount"}</h3></div>
          <button className="admin-icon-button" type="button" aria-label="Close discount form" disabled={saving} onClick={onClose}>×</button>
        </div>
        <div className="admin-form-grid">
          <label className="admin-form-wide">Customer
            <select name="customerUid" value={form.customerUid} disabled={Boolean(discount)} onChange={(event) => setForm((current) => ({ ...current, customerUid: event.target.value }))} required>
              <option value="">Select customer</option>
              {customers.map((customer) => <option key={customer.uid} value={customer.uid}>{customer.displayName || customer.email || "Customer"} — {customer.phoneNumber || customer.uid}</option>)}
            </select>
          </label>
          <label className="admin-form-wide">Offer title<input value={form.title} maxLength="80" placeholder="VIP customer offer" onChange={(event) => setForm((current) => ({ ...current, title: event.target.value }))} required /></label>
          <label className="admin-form-wide">Description<textarea value={form.description} maxLength="500" placeholder="Conditions and offer details" onChange={(event) => setForm((current) => ({ ...current, description: event.target.value }))} /></label>
          <label>Discount type<select value={form.discountType} onChange={(event) => setForm((current) => ({ ...current, discountType: event.target.value }))}><option value="percentage">Percentage (%)</option><option value="fixed">Fixed amount (₹)</option></select></label>
          <label>{form.discountType === "percentage" ? "Discount percent" : "Discount amount (₹)"}
            <input type="number" min="1" max={form.discountType === "percentage" ? 90 : 10000000} step={form.discountType === "percentage" ? "1" : "0.01"} value={form.discountValue} onChange={(event) => setForm((current) => ({ ...current, discountValue: Number(event.target.value) }))} required />
          </label>
          <label>Minimum order (₹)<input type="number" min="0" max="10000000" step="0.01" value={form.minimumOrderAmount} onChange={(event) => setForm((current) => ({ ...current, minimumOrderAmount: Number(event.target.value) }))} /></label>
          <label>Maximum discount (₹)<input type="number" min="0" max="10000000" step="0.01" value={form.maximumDiscountAmount} onChange={(event) => setForm((current) => ({ ...current, maximumDiscountAmount: Number(event.target.value) }))} /></label>
          <label>Start date<input type="date" value={form.startsAt} onChange={(event) => setForm((current) => ({ ...current, startsAt: event.target.value }))} /></label>
          <label>Expiry date<input type="date" value={form.expiresAt} onChange={(event) => setForm((current) => ({ ...current, expiresAt: event.target.value }))} /></label>
          <label className="admin-form-wide">Status<select value={form.active ? "active" : "inactive"} onChange={(event) => setForm((current) => ({ ...current, active: event.target.value === "active" }))}><option value="active">Active</option><option value="inactive">Inactive</option></select></label>
        </div>
        {formError && <p className="admin-error" role="alert">{formError}</p>}
        <div className="admin-form-actions">
          <button className="admin-secondary-button" type="button" disabled={saving} onClick={onClose}>Cancel</button>
          <button className="admin-primary-button" type="submit" disabled={saving || !form.customerUid}>{saving ? "Saving…" : "Save discount"}</button>
        </div>
      </form>
    </div>
  );
}

function CustomersTable({ customers }) {
  if (!customers?.length) return <div className="admin-empty">No customer accounts found.</div>;
  return (
    <div className="admin-table-wrap">
      <table className="admin-table">
        <thead><tr><th>Customer</th><th>Contact</th><th>Saved address</th><th>Rewards</th><th>Joined</th><th>Account</th></tr></thead>
        <tbody>
          {customers.map((customer) => (
            <tr key={customer.uid}>
              <td><strong>{customer.displayName || customer.email || "Customer"}</strong>{customer.displayName && <small className="admin-cell-subtitle">{customer.email}</small>}</td>
              <td>{customer.phoneNumber || "—"}{customer.email && <small className="admin-cell-subtitle">{customer.email}</small>}</td>
              <td className="admin-order-address">
                {customer.primaryAddress
                  ? <>
                      <strong>{customer.primaryAddress.recipient || customer.primaryAddress.label || "Saved address"}</strong>
                      <small className="admin-cell-subtitle">{[customer.primaryAddress.line1, customer.primaryAddress.line2, customer.primaryAddress.city, customer.primaryAddress.state, customer.primaryAddress.postalCode].filter(Boolean).join(", ")}</small>
                      {customer.primaryAddress.phone && <small className="admin-cell-subtitle">Phone: {customer.primaryAddress.phone}</small>}
                    </>
                  : "—"}
              </td>
              <td>
                <strong>{customer.completedOrders || 0} completed</strong>
                <small className="admin-cell-subtitle">{customer.pendingReward || "Unavailable"}</small>
                {(customer.personalDiscounts || []).map((discount) => (
                  <small className="admin-cell-subtitle admin-personal-discount" key={discount.discountId}>
                    {getPersonalDiscountStatus(discount)}: {discount.title || "Personal offer"} · {discount.discountType === "fixed" ? formatPrice(discount.discountValue || 0) : `${discount.discountValue ?? discount.percent ?? 0}%`}
                  </small>
                ))}
              </td>
              <td>{formatDate(customer.createdAt)}</td>
              <td><span className={`admin-account-status${customer.disabled ? " is-disabled" : ""}`}>{customer.disabled ? "Disabled" : "Active"}</span></td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

function ProductEditor({ product, onClose, onSave }) {
  const [saving, setSaving] = useState(false);
  const [formError, setFormError] = useState("");
  const [form, setForm] = useState(() => ({
    name: product?.name || "",
    category: product?.category || "Goat",
    weight: product?.weight || "500 g",
    price: product?.price ?? "",
    originalPrice: product?.originalPrice ?? "",
    description: product?.description || "",
    image: product?.image || "",
    badge: product?.badge || "",
  }));
  const editing = Boolean(product);

  function updateField(event) {
    setForm((current) => ({ ...current, [event.target.name]: event.target.value }));
  }

  async function submit(event) {
    event.preventDefault();
    setFormError("");
    setSaving(true);
    const slug = form.name.trim().toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "");
    try {
      await onSave({
        ...form,
        id: product?.id || `${slug.slice(0, 60) || "product"}-${Date.now().toString(36)}`,
        name: form.name.trim(),
        weight: form.weight.trim(),
        price: Number(form.price),
        originalPrice: form.originalPrice === "" ? null : Number(form.originalPrice),
        description: form.description.trim(),
        image: form.image.trim(),
        badge: form.badge.trim(),
      });
    } catch (error) {
      setFormError(getAdminActionErrorMessage(error, "Could not save this product."));
    } finally {
      setSaving(false);
    }
  }

  return (
    <div className="admin-modal-overlay" onMouseDown={(event) => { if (event.target === event.currentTarget && !saving) onClose(); }}>
      <form className="admin-product-form" onSubmit={submit} role="dialog" aria-modal="true" aria-labelledby="admin-product-form-title">
        <div className="admin-form-heading">
          <div><p className="admin-eyebrow">{editing ? "EDIT CATALOG ITEM" : "NEW CATALOG ITEM"}</p><h3 id="admin-product-form-title">{editing ? "Edit product" : "Add product"}</h3></div>
          <button className="admin-icon-button" type="button" aria-label="Close product form" disabled={saving} onClick={onClose}>×</button>
        </div>
        <div className="admin-form-grid">
          <label>Product name<input name="name" value={form.name} onChange={updateField} maxLength="100" required /></label>
          <label>Category<select name="category" value={form.category} onChange={updateField}><option>Goat</option><option>Sheep</option><option>Mutton</option></select></label>
          <label>Weight<input name="weight" value={form.weight} onChange={updateField} maxLength="20" placeholder="500 g or 1 kg" required /></label>
          <label>Selling price (₹)<input name="price" type="number" min="0.01" max="10000000" step="0.01" value={form.price} onChange={updateField} required /></label>
          <label>Original price (₹)<input name="originalPrice" type="number" min="0.01" max="10000000" step="0.01" value={form.originalPrice} onChange={updateField} placeholder="Optional; shown crossed out" /></label>
          <label>Badge<input name="badge" value={form.badge} onChange={updateField} maxLength="40" placeholder="Optional" /></label>
          <label className="admin-form-wide">Image URL<input name="image" type="url" value={form.image} onChange={updateField} maxLength="500" required /></label>
          <label className="admin-form-wide">Description<textarea name="description" value={form.description} onChange={updateField} maxLength="500" rows="3" required /></label>
        </div>
        {formError && <p className="admin-error" role="alert">{formError}</p>}
        <div className="admin-form-actions">
          <button className="admin-secondary-button" type="button" disabled={saving} onClick={onClose}>Cancel</button>
          <button className="admin-primary-button" type="submit" disabled={saving}>{saving ? "Saving…" : editing ? "Save changes" : "Add product"}</button>
        </div>
      </form>
    </div>
  );
}

export default function AdminDashboard() {
  const { user, authReady } = useAdminAuth();
  const pathname = window.location.pathname.replace(/\/+$/, "") || "/admin";
  const section = sections[pathname] || "overview";
  const [access, setAccess] = useState("checking");
  const [data, setData] = useState(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const [adminEmail, setAdminEmail] = useState("");
  const [adminPassword, setAdminPassword] = useState("");
  const [signingIn, setSigningIn] = useState(false);
  const [reloadKey, setReloadKey] = useState(0);
  const [productDialog, setProductDialog] = useState(null);
  const [updatingOrderId, setUpdatingOrderId] = useState("");
  const [deletingProductId, setDeletingProductId] = useState("");
  const [orderSearch, setOrderSearch] = useState("");
  const [orderStatusFilter, setOrderStatusFilter] = useState("all");
  const [orderPaymentFilter, setOrderPaymentFilter] = useState("all");
  const [orderDateFilter, setOrderDateFilter] = useState("");
  const [productSearch, setProductSearch] = useState("");
  const [productCategoryFilter, setProductCategoryFilter] = useState("all");
  const [discountDialog, setDiscountDialog] = useState(null);
  const [deletingDiscountUid, setDeletingDiscountUid] = useState("");

  const filteredOrders = (data?.orders || []).filter((order) => {
    const searchable = [
      order.id,
      getOrderTitle(order),
      order.customerName,
      order.name,
      order.phone,
      order.phoneNumber,
      order.email,
      order.address,
    ].join(" ").toLowerCase();
    return searchable.includes(orderSearch.trim().toLowerCase())
      && (orderStatusFilter === "all" || (order.status || "pending_confirmation") === orderStatusFilter)
      && (orderPaymentFilter === "all" || (order.paymentStatus || "due") === orderPaymentFilter)
      && (!orderDateFilter || formatDate(order.createdAt) === formatDate(orderDateFilter));
  });

  const filteredProducts = (data?.products || []).filter((product) => (
    `${product.name || ""} ${product.category || ""} ${product.weight || ""}`
      .toLowerCase()
      .includes(productSearch.trim().toLowerCase())
    && (productCategoryFilter === "all" || product.category === productCategoryFilter)
  ));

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

  useEffect(() => {
    let active = true;
    if (access !== "allowed") return undefined;
    setLoading(true);
    setError("");
    setNotice("");
    let request;
    if (section === "orders") request = listAdminOrders();
    else if (section === "products") request = listAdminProducts();
    else if (section === "customers") request = listAdminCustomers();
    else request = getAdminDashboard();

    request
      .then((result) => { if (active) setData(result); })
      .catch((loadError) => { if (active) setError(loadError?.message || "Could not load dashboard data."); })
      .finally(() => { if (active) setLoading(false); });
    return () => { active = false; };
  }, [access, section, reloadKey]);

  const heading = {
    overview: ["Overview", "A clear view of your store today."],
    orders: ["Orders", "Review orders and keep each one moving."],
    products: ["Products", "Manage the cuts shown in your storefront."],
    customers: ["Customers", "Browse customer accounts and activity."],
  }[section];

  async function handleOrderStatusChange(orderId, status) {
    setUpdatingOrderId(orderId);
    setError("");
    setNotice("");
    let cancellationReason = "";
    if (status === "cancelled") {
      cancellationReason = window.prompt("Reason for cancelling this order?");
      if (!cancellationReason?.trim()) {
        setUpdatingOrderId("");
        return;
      }
    }
    try {
      const updatedOrder = await updateAdminOrderStatus(orderId, status, {
        cancellationReason: cancellationReason.trim(),
      });
      setData((current) => ({
        ...current,
        orders: current.orders?.map((order) => order.id === orderId ? { ...order, ...updatedOrder } : order),
        recentOrders: current.recentOrders?.map((order) => order.id === orderId ? { ...order, ...updatedOrder } : order),
      }));
      setNotice(`Order #${orderId.slice(-8)} updated to ${status.replace(/_/g, " ")}.`);
    } catch (updateError) {
      setError(getAdminActionErrorMessage(updateError, "Could not update the order."));
    } finally {
      setUpdatingOrderId("");
    }
  }

  async function handleSaveProduct(product) {
    setError("");
    const savedProduct = await saveAdminProduct(product);
    setData((current) => {
      const products = current.products || [];
      const exists = products.some((item) => item.id === savedProduct.id);
      return {
        ...current,
        products: exists
          ? products.map((item) => item.id === savedProduct.id ? savedProduct : item)
          : [...products, savedProduct],
      };
    });
    setProductDialog(null);
    setNotice(`${savedProduct.name} ${productDialog?.mode === "edit" ? "updated" : "added"}.`);
  }

  async function handleDeleteProduct(product) {
    if (!window.confirm(`Delete ${product.name} from the store catalog?`)) return;
    setDeletingProductId(product.id);
    setError("");
    setNotice("");
    try {
      await deleteAdminProduct(product.id);
      setData((current) => ({ ...current, products: current.products.filter((item) => item.id !== product.id) }));
      setNotice(`${product.name} deleted.`);
    } catch (deleteError) {
      setError(getAdminActionErrorMessage(deleteError, "Could not delete the product."));
    } finally {
      setDeletingProductId("");
    }
  }

  async function handleSavePersonalDiscount(discount) {
    setError("");
    try {
      const saved = await savePersonalDiscount(discount);
      setData((current) => {
        const discounts = current.personalDiscounts || [];
        const exists = discounts.some((item) => item.discountId === saved.discountId);
        return {
          ...current,
          personalDiscounts: exists
            ? discounts.map((item) => item.discountId === saved.discountId ? { ...item, ...saved } : item)
            : [...discounts, saved],
        };
      });
      setDiscountDialog(null);
      setNotice(`Personal discount saved for ${saved.title}.`);
    } catch (saveError) {
      setError(saveError?.message || "Could not save the personal discount.");
    }
  }

  async function handleDeletePersonalDiscount(discount) {
    if (!window.confirm(`Remove the personal discount for ${discount.title || "this customer"}?`)) return;
    setDeletingDiscountUid(discount.discountId);
    setError("");
    setNotice("");
    try {
      await deletePersonalDiscount(discount.discountId);
      setData((current) => ({
        ...current,
        personalDiscounts: (current.personalDiscounts || []).map((item) => item.discountId === discount.discountId
          ? {
              ...item,
              deleted: true,
              active: false,
              status: item.consumedByOrderId ? "used" : "inactive",
            }
          : item),
      }));
      setNotice("Personal discount removed from the customer account.");
    } catch (deleteError) {
      setError(getAdminActionErrorMessage(deleteError, "Could not remove the personal discount."));
    } finally {
      setDeletingDiscountUid("");
    }
  }

  async function handlePaymentStatusChange(orderId, _orderStatus, paymentStatus) {
    setUpdatingOrderId(orderId);
    setError("");
    setNotice("");
    try {
      const updatedOrder = await updateAdminOrderPayment(orderId, paymentStatus);
      setData((current) => ({
        ...current,
        orders: current.orders?.map((order) => order.id === orderId ? { ...order, paymentStatus: updatedOrder.paymentStatus || paymentStatus } : order),
        recentOrders: current.recentOrders?.map((order) => order.id === orderId ? { ...order, paymentStatus: updatedOrder.paymentStatus || paymentStatus } : order),
      }));
      setNotice(`Payment marked ${paymentStatus}.`);
    } catch (updateError) {
      setError(getAdminActionErrorMessage(updateError, "Could not update payment status."));
    } finally {
      setUpdatingOrderId("");
    }
  }

  function exportFilteredOrders() {
    const rows = [
      ["Order", "Customer", "Phone", "Date", "Address", "Items", "Total", "Status", "Payment"],
      ...filteredOrders.map((order) => [
        order.id,
        order.customerName || order.name || "",
        order.phone || order.phoneNumber || "",
        formatDate(order.createdAt),
        order.address || "",
        (order.items || []).map((item) => `${item.name} ${item.weight || ""} x${item.quantity || 1}`).join("; "),
        order.total || 0,
        order.status || "pending_confirmation",
        order.paymentStatus || "due",
      ]),
    ];
    const csv = rows.map((row) => row.map((value) => `"${String(value).replaceAll('"', '""')}"`).join(",")).join("\n");
    const url = URL.createObjectURL(new Blob([csv], { type: "text/csv;charset=utf-8" }));
    const link = document.createElement("a");
    link.href = url;
    link.download = `mekala-orders-${new Date().toISOString().slice(0, 10)}.csv`;
    link.click();
    URL.revokeObjectURL(url);
  }

  function printPackingSlips() {
    const printWindow = window.open("", "_blank", "width=900,height=700");
    if (!printWindow) return;
    const slips = filteredOrders.map((order) => `
      <section>
        <h2>Order #${order.id.slice(-8)}</h2>
        <p><strong>${order.customerName || order.name || "Customer"}</strong> · ${order.phone || order.phoneNumber || "—"}</p>
        <p>${order.address || "Address not recorded"}</p>
        ${(order.items || []).map((item) => `<p>${item.name || "Product"} — ${item.weight || ""} × ${item.quantity || 1}</p>`).join("")}
        <p><strong>Total: ${formatPrice(order.total || 0)}</strong> · ${order.paymentStatus || "due"}</p>
      </section>
    `).join("");
    printWindow.document.write(`<html><head><title>Packing slips</title><style>body{font-family:Arial,sans-serif;padding:24px}section{break-after:page;border:1px solid #ddd;padding:20px;margin-bottom:20px}p{margin:8px 0}</style></head><body>${slips}</body></html>`);
    printWindow.document.close();
    printWindow.print();
  }

  if (access === "checking") {
    return <main className="admin-auth-screen" role="status"><span className="admin-spinner" />Checking administrator access…</main>;
  }

  if (access === "signed-out") {
    return (
      <main className="admin-auth-screen">
        <form className="admin-auth-card" onSubmit={async (event) => {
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
        }}>
          <p className="admin-eyebrow">SECURE STAFF ACCESS</p>
          <h1>Admin sign in</h1>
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

  return (
    <AdminLayout>
      <div className="admin-page-heading">
        <div><p className="admin-eyebrow">MEKALA STORE MANAGEMENT</p><h1>{heading[0]}</h1><p>{heading[1]}</p></div>
        {access === "allowed" && <button className="admin-refresh-button" onClick={() => setReloadKey((value) => value + 1)} type="button" aria-label="Refresh dashboard"><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M20 11a8 8 0 1 0-2.34 5.66M20 4v7h-7" /></svg><span>Refresh</span></button>}
      </div>
      {access === "checking" && <div className="admin-state"><span className="admin-spinner" />Checking administrator access…</div>}
      {access === "signed-out" && authReady && <div className="admin-state"><h2>Sign in required</h2><p>Use an authenticated administrator account to open the dashboard.</p></div>}
      {access === "denied" && <div className="admin-state"><h2>Administrator access required</h2><p>This signed-in account does not have permission to view store management tools.</p></div>}
      {access === "error" && <div className="admin-state"><h2>Could not verify access</h2><p>{error}</p></div>}
      {access === "allowed" && (
        <>
          {error && <p className="admin-error" role="alert">{error}</p>}
          {notice && <p className="admin-success" role="status">{notice}</p>}
          {loading && <div className="admin-loading"><span className="admin-spinner" />Loading dashboard data…</div>}
          {!loading && section === "overview" && data && (
            <>
              <div className="admin-metrics">
                <MetricCard label="Orders" value={data.metrics.recentOrders} note="Orders in the store" />
                <MetricCard label="Open orders" value={data.metrics.openOrders} note="Awaiting completion or cancellation" />
                <MetricCard label="Catalog products" value={data.metrics.products} note="Available cuts" />
                <MetricCard label="Customer accounts" value={data.metrics.customers} note="Registered accounts" />
              </div>
              <section className="admin-panel">
                <div className="admin-panel-heading"><div><h2>Recent orders</h2><p>Customer details and order progress.</p></div><a href="/admin/orders">View all <span aria-hidden="true">→</span></a></div>
                <OrdersTable orders={data.recentOrders} onStatusChange={handleOrderStatusChange} onPaymentStatusChange={handlePaymentStatusChange} updatingOrderId={updatingOrderId} />
              </section>
            </>
          )}
          {!loading && section === "orders" && data && (
            <section className="admin-panel">
              <div className="admin-panel-heading">
                <div><h2>Orders</h2><p>Customer contact, delivery details, items, weights, and status.</p></div>
                <span className="admin-count">{filteredOrders.length} of {data.orders.length} orders</span>
              </div>
              <div className="admin-table-toolbar">
                <input
                  aria-label="Search orders"
                  className="admin-search"
                  placeholder="Search customer, order, phone..."
                  value={orderSearch}
                  onChange={(event) => setOrderSearch(event.target.value)}
                />
                <select className="admin-filter" aria-label="Filter orders by status" value={orderStatusFilter} onChange={(event) => setOrderStatusFilter(event.target.value)}>
                  <option value="all">All statuses</option>
                  {orderStatuses.map(([value, label]) => <option key={value} value={value}>{label}</option>)}
                </select>
                <select className="admin-filter" aria-label="Filter orders by payment" value={orderPaymentFilter} onChange={(event) => setOrderPaymentFilter(event.target.value)}>
                  <option value="all">All payments</option>
                  <option value="due">Payment due</option>
                  <option value="pending">UPI verification pending</option>
                  <option value="collected">Collected</option>
                  <option value="failed">Failed</option>
                  <option value="refunded">Refunded</option>
                </select>
                <input className="admin-filter admin-date-filter" type="date" aria-label="Filter by order date" value={orderDateFilter} onChange={(event) => setOrderDateFilter(event.target.value)} />
                <button className="admin-secondary-button" type="button" onClick={exportFilteredOrders}>Export CSV</button>
                <button className="admin-secondary-button" type="button" onClick={printPackingSlips}>Print packing slips</button>
              </div>
              <OrdersTable orders={filteredOrders} onStatusChange={handleOrderStatusChange} onPaymentStatusChange={handlePaymentStatusChange} updatingOrderId={updatingOrderId} />
            </section>
          )}
          {!loading && section === "products" && data && (
            <section className="admin-panel">
              <div className="admin-panel-heading">
                <div><h2>Store catalog</h2><p>Manage selling prices, weights, and crossed-out original prices.</p></div>
                <div className="admin-product-heading-actions"><span className="admin-count">{filteredProducts.length} of {data.products.length} products</span><button className="admin-primary-button" type="button" onClick={() => setProductDialog({ mode: "add" })}>Add product</button></div>
              </div>
              <div className="admin-table-toolbar">
                <input
                  aria-label="Search products"
                  className="admin-search"
                  placeholder="Search product, category, weight..."
                  value={productSearch}
                  onChange={(event) => setProductSearch(event.target.value)}
                />
                <select className="admin-filter" aria-label="Filter products by category" value={productCategoryFilter} onChange={(event) => setProductCategoryFilter(event.target.value)}>
                  <option value="all">All categories</option>
                  <option value="Goat">Goat</option>
                  <option value="Sheep">Sheep</option>
                  <option value="Mutton">Mutton</option>
                </select>
              </div>
              <ProductsTable products={filteredProducts} onEdit={(product) => setProductDialog({ mode: "edit", product })} onDelete={handleDeleteProduct} deletingProductId={deletingProductId} />
            </section>
          )}
          {!loading && section === "customers" && data && (
            <>
              <section className="admin-panel">
                <div className="admin-panel-heading">
                  <div><h2>Personal customer discounts</h2><p>Assign percentage or fixed special offers to selected customer accounts.</p></div>
                  <button className="admin-primary-button" type="button" onClick={() => setDiscountDialog({ mode: "add" })}>Add discount</button>
                </div>
                {(data.personalDiscounts || []).length ? (
                  <div className="admin-table-wrap">
                    <table className="admin-table">
                      <thead><tr><th>Customer</th><th>Offer</th><th>Discount</th><th>Conditions</th><th>Assigned</th><th>Status</th><th>Redemption</th><th>Actions</th></tr></thead>
                      <tbody>
                        {(data.personalDiscounts || []).map((discount) => {
                          const customer = data.customers.find((item) => item.uid === discount.customerUid);
                          return (
                            <tr key={discount.discountId}>
                              <td><strong>{customer?.displayName || customer?.email || "Customer"}</strong><small className="admin-cell-subtitle">{customer?.phoneNumber || discount.customerUid}</small></td>
                              <td>{discount.title || "Personal special"}</td>
                              <td>{discount.discountType === "fixed"
                                ? `₹${discount.discountValue ?? 0}`
                                : `${discount.discountValue ?? discount.percent ?? 0}%`}</td>
                              <td>{Number(discount.minimumOrderAmount || 0) > 0
                                ? `Min ${formatPrice(discount.minimumOrderAmount)}`
                                : "No minimum"}
                                {Number(discount.maximumDiscountAmount || 0) > 0 && <small className="admin-cell-subtitle">Max discount {formatPrice(discount.maximumDiscountAmount)}</small>}
                                {discount.startsAt && <small className="admin-cell-subtitle">Starts {discount.startsAt}</small>}
                                {discount.expiresAt && <small className="admin-cell-subtitle">Expires {discount.expiresAt}</small>}
                              </td>
                              <td>{formatDate(discount.assignedAt)}</td>
                              <td>{discount.deleted ? `${getPersonalDiscountStatus(discount)} · Deleted` : getPersonalDiscountStatus(discount)}</td>
                              <td>{discount.redeemedOrderId || discount.consumedByOrderId || discount.reservedByOrderId || discount.lastRedeemedOrderId
                                ? <>{`#${(discount.redeemedOrderId || discount.consumedByOrderId || discount.reservedByOrderId || discount.lastRedeemedOrderId).slice(-8)}`}<small className="admin-cell-subtitle">{formatDate(discount.redeemedAt || discount.consumedAt || discount.reservedAt || discount.lastRedeemedAt)}</small></>
                                : "—"}</td>
                              <td><div className="admin-product-actions"><button className="admin-small-button" type="button" disabled={discount.deleted} onClick={() => setDiscountDialog({ mode: "edit", discount })}>Edit</button><button className="admin-small-button" type="button" disabled={discount.deleted || Boolean(discount.consumedByOrderId) || Boolean(discount.reservedByOrderId)} onClick={() => handleSavePersonalDiscount({ ...discount, active: !discount.active })}>{discount.active ? "Deactivate" : "Activate"}</button><button className="admin-small-button is-danger" type="button" disabled={discount.deleted || Boolean(discount.reservedByOrderId) || deletingDiscountUid === discount.discountId} onClick={() => handleDeletePersonalDiscount(discount)}>{deletingDiscountUid === discount.discountId ? "Removing…" : "Delete"}</button></div></td>
                            </tr>
                          );
                        })}
                      </tbody>
                    </table>
                  </div>
                ) : <div className="admin-empty">No personal discounts have been created.</div>}
              </section>
              <section className="admin-panel"><div className="admin-panel-heading"><div><h2>Pending admin requests</h2><p>Review requests and run <code>npm run admin:role -- &lt;email&gt;</code> or update the user in Appwrite Console.</p></div><span className="admin-count">{data.adminRequests.length} shown</span></div><AdminRequestsTable requests={data.adminRequests} /></section>
              <section className="admin-panel">
                <div className="admin-panel-heading">
                  <div><h2>Customer profiles</h2><p>Profile, saved address, rewards, and personal discount details.</p></div>
                  <span className="admin-count">{data.customers.length} shown</span>
                </div>
                <CustomersTable customers={data.customers.map((customer) => ({
                  ...customer,
                  personalDiscounts: (data.personalDiscounts || []).filter((discount) => discount.customerUid === customer.uid),
                }))} />
              </section>
            </>
          )}
        </>
      )}
      {access === "allowed" && productDialog && <ProductEditor key={productDialog.product?.id || productDialog.mode} product={productDialog.product} onClose={() => setProductDialog(null)} onSave={handleSaveProduct} />}
      {access === "allowed" && discountDialog && <PersonalDiscountEditor customers={data?.customers || []} discount={discountDialog.discount} onClose={() => setDiscountDialog(null)} onSave={handleSavePersonalDiscount} />}
    </AdminLayout>
  );
}
