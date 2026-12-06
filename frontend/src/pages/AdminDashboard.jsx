import { useEffect, useState } from "react";
import AdminLayout from "../layouts/AdminLayout.jsx";
import { getOrderTitle } from "../components/OrderProgress.jsx";
import { useAdminAuth } from "../hooks/useAdminAuth.js";
import {
  deleteAdminProduct,
  deletePersonalDiscount,
  getAdminActionErrorMessage,
  getAdminDashboard,
  getAdminOrderAudit,
  grantAdminAccess,
  listAdminCustomers,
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

function formatDateTime(value) {
  if (!value) return "—";
  const date = new Date(typeof value?.toDate === "function" ? value.toDate() : value);
  return Number.isNaN(date.getTime()) ? "—" : date.toLocaleString();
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

function OrdersTable({ orders, onStatusChange, onPaymentStatusChange, onInspectOrder, updatingOrderId }) {
  if (!orders?.length) return <div className="admin-empty">No orders match the current view.</div>;
  return (
    <div className="admin-table-wrap">
      <table className="admin-table">
        <thead><tr><th>Order</th><th>Customer</th><th>Phone</th><th>Order date</th><th>Delivery date</th><th>Items · kg</th><th>Address</th><th>Total</th><th>Status &amp; actions</th></tr></thead>
        <tbody>
          {orders.map((order) => (
            <tr key={order.id}>
              <td className="admin-order-name">
                <strong>{getOrderTitle(order)}</strong>
                <small className="admin-cell-subtitle">#{order.id.slice(-8)}</small>
                <span className={`admin-status is-${order.status || "pending_confirmation"}`}>{(order.status || "Pending confirmation").replace(/_/g, " ")}</span>
              </td>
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
              <td>
                <strong>{formatPrice(order.total || 0)}</strong>
                {Number(order.discountAmount || 0) > 0 && <small className="admin-cell-subtitle">Saved {formatPrice(order.discountAmount)}</small>}
              </td>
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
                  <div className="admin-row-buttons">
                    <button className="admin-small-button" type="button" onClick={() => onInspectOrder(order)}>Details</button>
                    {order.status === "out_for_delivery" && (
                      <button className="admin-small-button" type="button" disabled={updatingOrderId === order.id} onClick={() => onStatusChange(order.id, "delivered")}>Mark delivered</button>
                    )}
                    {order.status === "delivered" && (
                      <button className="admin-small-button" type="button" disabled={updatingOrderId === order.id} onClick={() => onStatusChange(order.id, "completed")}>Complete</button>
                    )}
                    {!["completed", "cancelled", "delivered", "out_for_delivery"].includes(order.status) && (
                      <button className="admin-small-button is-danger" type="button" disabled={updatingOrderId === order.id} onClick={() => onStatusChange(order.id, "cancelled")}>Cancel</button>
                    )}
                  </div>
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

function ProductsTable({ products, onEdit, onDuplicate, onDelete, deletingProductId }) {
  if (!products?.length) return <div className="admin-empty">No products match the current filter.</div>;
  return (
    <div className="admin-table-wrap">
      <table className="admin-table">
        <thead><tr><th>Product</th><th>Category</th><th>Weight</th><th>Selling price</th><th>Original price</th><th>Badge</th><th>Actions</th></tr></thead>
        <tbody>
          {products.map((product) => (
            <tr key={product.id}>
              <td>
                <div className="admin-product-cell">
                  <img src={product.image} alt="" />
                  <div><strong>{product.name}</strong><small className="admin-cell-subtitle">{product.id}</small></div>
                </div>
              </td>
              <td>{product.category}</td>
              <td>{product.weight}</td>
              <td>{formatPrice(product.price)}</td>
              <td>{product.originalPrice ? formatPrice(product.originalPrice) : "—"}</td>
              <td>{product.badge || "—"}</td>
              <td>
                <div className="admin-row-buttons">
                  <button className="admin-small-button" type="button" onClick={() => onEdit(product)}>Edit</button>
                  <button className="admin-small-button" type="button" onClick={() => onDuplicate(product)}>Duplicate</button>
                  <button className="admin-small-button is-danger" type="button" disabled={deletingProductId === product.id} onClick={() => onDelete(product)}>
                    {deletingProductId === product.id ? "Deleting…" : "Delete"}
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

function AdminRequestsTable({ requests, onApprove, onReject, processingRequestUid }) {
  if (!requests?.length) return <div className="admin-empty">No admin access requests found.</div>;
  return (
    <div className="admin-table-wrap">
      <table className="admin-table">
        <thead><tr><th>Name</th><th>Email</th><th>Requested</th><th>Status</th><th>Actions</th></tr></thead>
        <tbody>
          {requests.map((request) => {
            const status = request.status || "pending";
            const busy = processingRequestUid === request.uid;
            return (
              <tr key={request.uid}>
                <td><strong>{request.name || "Applicant"}</strong></td>
                <td>{request.email}</td>
                <td>{formatDate(request.createdAt?.toDate?.() || request.createdAt)}</td>
                <td>
                  <span className={`admin-status is-${status === "approved" ? "completed" : status === "rejected" ? "cancelled" : "confirmed"}`}>
                    {status}
                  </span>
                </td>
                <td>
                  <div className="admin-row-buttons">
                    <button
                      className="admin-small-button"
                      type="button"
                      disabled={busy || status === "approved" || !request.email}
                      onClick={() => onApprove(request)}
                    >
                      {busy ? "Updating…" : status === "approved" ? "Approved" : "Approve"}
                    </button>
                    <button
                      className="admin-small-button is-danger"
                      type="button"
                      disabled={busy || status === "approved" || status === "rejected"}
                      onClick={() => onReject(request)}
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

function CustomersTable({ customers, onInspectCustomer, onToggleStatus, togglingUid }) {
  if (!customers?.length) return <div className="admin-empty">No customer accounts match the current view.</div>;
  return (
    <div className="admin-table-wrap">
      <table className="admin-table">
        <thead><tr><th>Customer</th><th>Contact</th><th>Saved address</th><th>Rewards</th><th>Joined</th><th>Account</th><th>Actions</th></tr></thead>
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
              <td>
                <div className="admin-row-buttons">
                  <button className="admin-small-button" type="button" onClick={() => onInspectCustomer(customer)}>Details</button>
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

function ProductEditor({ product, mode = "add", onClose, onSave }) {
  const [saving, setSaving] = useState(false);
  const [formError, setFormError] = useState("");
  const [form, setForm] = useState(() => ({
    name: mode === "duplicate" && product?.name ? `${product.name} (Copy)` : product?.name || "",
    category: product?.category || "Goat",
    weight: product?.weight || "500 g",
    price: product?.price ?? "",
    originalPrice: product?.originalPrice ?? "",
    description: product?.description || "",
    image: product?.image || "",
    badge: product?.badge || "",
  }));
  const editing = mode === "edit";
  const previewDiscount = Number(form.originalPrice) > Number(form.price) && Number(form.price) > 0
    ? Math.round((1 - Number(form.price) / Number(form.originalPrice)) * 100)
    : 0;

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
        id: editing && product?.id ? product.id : `${slug.slice(0, 26) || "product"}-${Date.now().toString(36)}`,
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
          <label className="admin-form-wide">Image URL (HTTPS)<input name="image" type="url" value={form.image} onChange={updateField} maxLength="500" required /></label>
          {form.image && (
            <div className="admin-form-wide admin-image-preview">
              <img src={form.image} alt="" />
              <div>
                <strong>{form.name || "Product preview"}</strong>
                <small className="admin-cell-subtitle">
                  {form.category} · {form.weight || "Weight"}{previewDiscount > 0 ? ` · ${previewDiscount}% off original price` : ""}
                </small>
              </div>
            </div>
          )}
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

function OrderDetailsModal({ order, onClose }) {
  const [audit, setAudit] = useState([]);
  const [auditLoading, setAuditLoading] = useState(true);
  const [auditError, setAuditError] = useState("");

  useEffect(() => {
    let active = true;
    setAuditLoading(true);
    setAuditError("");
    getAdminOrderAudit(order.id)
      .then((history) => { if (active) setAudit(history); })
      .catch((error) => { if (active) setAuditError(getAdminActionErrorMessage(error, "Could not load audit trail.")); })
      .finally(() => { if (active) setAuditLoading(false); });
    return () => { active = false; };
  }, [order.id]);

  return (
    <div className="admin-modal-overlay" onMouseDown={(event) => { if (event.target === event.currentTarget) onClose(); }}>
      <div className="admin-product-form" role="dialog" aria-modal="true" aria-labelledby="order-detail-title">
        <div className="admin-form-heading">
          <div>
            <p className="admin-eyebrow">ORDER #{order.id.slice(-8)}</p>
            <h3 id="order-detail-title">{getOrderTitle(order)}</h3>
          </div>
          <button className="admin-icon-button" type="button" aria-label="Close order details" onClick={onClose}>×</button>
        </div>

        <div className="admin-detail-grid">
          <div className="admin-detail-box">
            <span>Customer</span>
            <strong>{order.customerName || order.name || "Customer"}</strong>
            <p>{order.phone || order.phoneNumber || "No phone"} · {order.email || "No email"}</p>
          </div>
          <div className="admin-detail-box">
            <span>Fulfillment &amp; Schedule</span>
            <strong>{order.fulfillment || "Pickup"}</strong>
            <p>Delivery date: {formatDate(order.deliveryDate)} · Placed: {formatDateTime(order.createdAt)}</p>
          </div>
          <div className="admin-detail-box">
            <span>Address</span>
            <p>{order.address || "Counter pickup"}</p>
          </div>
          <div className="admin-detail-box">
            <span>Payment</span>
            <strong>{formatPrice(order.total || 0)} · {(order.paymentStatus || "due").toUpperCase()}</strong>
            <p>Method: {order.paymentMethod || "COD"}{order.paymentReference ? ` · Ref: ${order.paymentReference}` : ""}</p>
          </div>
        </div>

        <div className="admin-detail-box">
          <span>Order Items</span>
          {(order.items || []).map((item, index) => (
            <p key={`${item.id || item.name}-${index}`}>
              <strong>{item.name}</strong> ({item.weight || "—"}) × {item.quantity || 1} — {formatPrice(item.lineTotal ?? Number(item.price || 0) * Number(item.quantity || 1))}
            </p>
          ))}
          {Number(order.discountAmount || 0) > 0 && (
            <p><strong>Discount applied:</strong> −{formatPrice(order.discountAmount)} ({order.discountLabel || "Reward / offer"})</p>
          )}
          {order.cancellationReason && <p><strong>Cancellation reason:</strong> {order.cancellationReason}</p>}
        </div>

        <div style={{ marginTop: 16 }}>
          <p className="admin-eyebrow">STATUS AUDIT HISTORY</p>
          {auditLoading && <p className="admin-count">Loading audit trail…</p>}
          {auditError && <p className="admin-error">{auditError}</p>}
          {!auditLoading && !auditError && !audit.length && <p className="admin-count">No status changes recorded yet.</p>}
          {!!audit.length && (
            <div className="admin-audit-list">
              {audit.map((entry) => (
                <div className="admin-audit-item" key={entry.$id || `${entry.changedAt}-${entry.toStatus}`}>
                  <strong>{entry.fromStatus?.replace(/_/g, " ")} → {entry.toStatus?.replace(/_/g, " ")}</strong> · Payment: {entry.paymentStatus}
                  <small>{formatDateTime(entry.changedAt)} by {entry.actorEmail || entry.actorUid}</small>
                  {entry.cancellationReason && <small>Reason: {entry.cancellationReason}</small>}
                </div>
              ))}
            </div>
          )}
        </div>
      </div>
    </div>
  );
}

function CustomerDetailsModal({ customer, discounts, onClose }) {
  return (
    <div className="admin-modal-overlay" onMouseDown={(event) => { if (event.target === event.currentTarget) onClose(); }}>
      <div className="admin-product-form" role="dialog" aria-modal="true" aria-labelledby="customer-detail-title">
        <div className="admin-form-heading">
          <div>
            <p className="admin-eyebrow">CUSTOMER ACCOUNT</p>
            <h3 id="customer-detail-title">{customer.displayName || customer.email || "Customer"}</h3>
          </div>
          <button className="admin-icon-button" type="button" aria-label="Close customer details" onClick={onClose}>×</button>
        </div>

        <div className="admin-detail-grid">
          <div className="admin-detail-box">
            <span>Contact</span>
            <strong>{customer.phoneNumber || "No phone"}</strong>
            <p>{customer.email || "No email"}</p>
          </div>
          <div className="admin-detail-box">
            <span>Status &amp; Rewards</span>
            <strong>{customer.disabled ? "Disabled" : "Active"} · {customer.completedOrders || 0} completed orders</strong>
            <p>Next reward: {customer.pendingReward || "—"}</p>
          </div>
        </div>

        <div className="admin-detail-box">
          <span>Saved Addresses ({(customer.addresses || []).length})</span>
          {(customer.addresses || []).length ? (
            customer.addresses.map((address) => (
              <p key={address.id || address.$id}>
                <strong>{address.label || address.recipient || "Address"}:</strong>{" "}
                {[address.line1, address.line2, address.city, address.state, address.postalCode].filter(Boolean).join(", ")}
                {address.phone ? ` · ${address.phone}` : ""}
              </p>
            ))
          ) : (
            <p>No saved addresses.</p>
          )}
        </div>

        <div className="admin-detail-box" style={{ marginTop: 12 }}>
          <span>Personal Discounts ({discounts.length})</span>
          {discounts.length ? (
            discounts.map((discount) => (
              <p key={discount.discountId}>
                <strong>{discount.title}</strong> ({discount.discountType === "fixed" ? formatPrice(discount.discountValue) : `${discount.discountValue ?? discount.percent}%`}) — {getPersonalDiscountStatus(discount)}
              </p>
            ))
          ) : (
            <p>No personal discounts assigned.</p>
          )}
        </div>
      </div>
    </div>
  );
}

function CancelOrderModal({ orderId, onClose, onConfirm }) {
  const [reason, setReason] = useState("");
  const [submitting, setSubmitting] = useState(false);

  return (
    <div className="admin-modal-overlay" onMouseDown={(event) => { if (event.target === event.currentTarget && !submitting) onClose(); }}>
      <form
        className="admin-product-form"
        onSubmit={async (event) => {
          event.preventDefault();
          if (!reason.trim()) return;
          setSubmitting(true);
          try {
            await onConfirm(orderId, reason.trim());
          } finally {
            setSubmitting(false);
          }
        }}
        role="dialog"
        aria-modal="true"
        aria-labelledby="cancel-order-title"
      >
        <div className="admin-form-heading">
          <div><p className="admin-eyebrow">CANCEL ORDER #{orderId.slice(-8)}</p><h3 id="cancel-order-title">Enter cancellation reason</h3></div>
          <button className="admin-icon-button" type="button" aria-label="Close cancel modal" disabled={submitting} onClick={onClose}>×</button>
        </div>
        <div className="admin-form-grid">
          <label className="admin-form-wide">
            Reason shown on order audit
            <textarea value={reason} onChange={(event) => setReason(event.target.value)} maxLength="300" rows="3" placeholder="Out of stock, customer requested cancellation, etc." required />
          </label>
        </div>
        <div className="admin-form-actions">
          <button className="admin-secondary-button" type="button" disabled={submitting} onClick={onClose}>Keep order</button>
          <button className="admin-primary-button" type="submit" disabled={submitting || !reason.trim()}>{submitting ? "Cancelling…" : "Confirm cancellation"}</button>
        </div>
      </form>
    </div>
  );
}

export default function AdminDashboard() {
  const { user, authReady } = useAdminAuth();
  const pathname = window.location.pathname.replace(/\/+$/, "") || "/admin";
  const section = sections[pathname] || "overview";
  const initialStatus = new URLSearchParams(window.location.search).get("status") || "all";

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
  const [cancelOrderId, setCancelOrderId] = useState("");
  const [inspectingOrder, setInspectingOrder] = useState(null);
  const [inspectingCustomer, setInspectingCustomer] = useState(null);
  const [deletingProductId, setDeletingProductId] = useState("");

  const [orderSearch, setOrderSearch] = useState("");
  const [orderStatusFilter, setOrderStatusFilter] = useState(initialStatus);
  const [orderPaymentFilter, setOrderPaymentFilter] = useState("all");
  const [orderFulfillmentFilter, setOrderFulfillmentFilter] = useState("all");
  const [orderDateFilter, setOrderDateFilter] = useState("");

  const [productSearch, setProductSearch] = useState("");
  const [productCategoryFilter, setProductCategoryFilter] = useState("all");

  const [customerSearch, setCustomerSearch] = useState("");
  const [customerStatusFilter, setCustomerStatusFilter] = useState("all");
  const [togglingCustomerUid, setTogglingCustomerUid] = useState("");

  const [grantEmail, setGrantEmail] = useState("");
  const [grantingEmail, setGrantingEmail] = useState(false);
  const [processingRequestUid, setProcessingRequestUid] = useState("");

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
      && (orderFulfillmentFilter === "all" || (order.fulfillment || "Pickup") === orderFulfillmentFilter)
      && (!orderDateFilter || formatDate(order.createdAt) === formatDate(orderDateFilter));
  });

  const filteredProducts = (data?.products || []).filter((product) => (
    `${product.name || ""} ${product.category || ""} ${product.weight || ""}`
      .toLowerCase()
      .includes(productSearch.trim().toLowerCase())
    && (productCategoryFilter === "all" || product.category === productCategoryFilter)
  ));

  const filteredCustomers = (data?.customers || []).filter((customer) => {
    const searchable = `${customer.displayName || ""} ${customer.email || ""} ${customer.phoneNumber || ""} ${customer.uid || ""}`.toLowerCase();
    const matchesStatus = customerStatusFilter === "all"
      || (customerStatusFilter === "disabled" && customer.disabled)
      || (customerStatusFilter === "active" && !customer.disabled);
    return searchable.includes(customerSearch.trim().toLowerCase()) && matchesStatus;
  });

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
    overview: ["Overview", "Live store revenue, order pipeline, and top selling cuts."],
    orders: ["Orders", "Review orders, inspect audit trails, and keep fulfillment moving."],
    products: ["Products", "Manage cuts, pricing, badges, and storefront overrides."],
    customers: ["Customers & Access", "Manage customer accounts, personal offers, and admin access."],
  }[section];

  async function applyOrderStatusChange(orderId, status, cancellationReason = "") {
    setUpdatingOrderId(orderId);
    setError("");
    setNotice("");
    try {
      const updatedOrder = await updateAdminOrderStatus(orderId, status, {
        ...(status === "cancelled" ? { cancellationReason } : {}),
      });
      setData((current) => ({
        ...current,
        orders: current?.orders?.map((order) => order.id === orderId ? { ...order, ...updatedOrder, ...(cancellationReason ? { cancellationReason } : {}) } : order),
        recentOrders: current?.recentOrders?.map((order) => order.id === orderId ? { ...order, ...updatedOrder, ...(cancellationReason ? { cancellationReason } : {}) } : order),
      }));
      setNotice(`Order #${orderId.slice(-8)} updated to ${status.replace(/_/g, " ")}.`);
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

  async function handleSaveProduct(product) {
    setError("");
    const savedProduct = await saveAdminProduct(product);
    setData((current) => {
      const products = current?.products || [];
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
        const discounts = current?.personalDiscounts || [];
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

  async function handleGrantAdmin(email, requestUid = "") {
    if (!email.trim()) return;
    if (requestUid) setProcessingRequestUid(requestUid);
    else setGrantingEmail(true);
    setError("");
    setNotice("");
    try {
      const result = await grantAdminAccess(email);
      setData((current) => ({
        ...current,
        adminRequests: (current?.adminRequests || []).map((req) =>
          req.uid === result.uid || req.email === result.email ? { ...req, status: "approved" } : req,
        ),
        customers: (current?.customers || []).filter((customer) => customer.uid !== result.uid),
      }));
      if (!requestUid) setGrantEmail("");
      setNotice(`Admin access granted to ${result.email}.`);
    } catch (grantError) {
      setError(getAdminActionErrorMessage(grantError, "Could not grant admin access."));
    } finally {
      setGrantingEmail(false);
      setProcessingRequestUid("");
    }
  }

  async function handleRejectRequest(request) {
    setProcessingRequestUid(request.uid);
    setError("");
    setNotice("");
    try {
      await rejectAdminRequest(request.uid);
      setData((current) => ({
        ...current,
        adminRequests: (current?.adminRequests || []).map((item) =>
          item.uid === request.uid ? { ...item, status: "rejected" } : item,
        ),
      }));
      setNotice(`Rejected admin request for ${request.email}.`);
    } catch (rejectError) {
      setError(getAdminActionErrorMessage(rejectError, "Could not reject the admin request."));
    } finally {
      setProcessingRequestUid("");
    }
  }

  async function handleToggleCustomerStatus(customer) {
    const nextDisabled = !customer.disabled;
    setTogglingCustomerUid(customer.uid);
    setError("");
    setNotice("");
    try {
      await toggleCustomerStatus(customer.uid, nextDisabled);
      setData((current) => ({
        ...current,
        customers: (current?.customers || []).map((item) =>
          item.uid === customer.uid ? { ...item, disabled: nextDisabled } : item,
        ),
      }));
      setNotice(`${customer.displayName || customer.email || "Customer"} ${nextDisabled ? "disabled" : "enabled"}.`);
    } catch (toggleError) {
      setError(getAdminActionErrorMessage(toggleError, "Could not update account status."));
    } finally {
      setTogglingCustomerUid("");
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
        orders: current?.orders?.map((order) => order.id === orderId ? { ...order, paymentStatus: updatedOrder.paymentStatus || paymentStatus } : order),
        recentOrders: current?.recentOrders?.map((order) => order.id === orderId ? { ...order, paymentStatus: updatedOrder.paymentStatus || paymentStatus } : order),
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
      ["Order", "Customer", "Phone", "Date", "Fulfillment", "Address", "Items", "Total", "Status", "Payment"],
      ...filteredOrders.map((order) => [
        order.id,
        order.customerName || order.name || "",
        order.phone || order.phoneNumber || "",
        formatDate(order.createdAt),
        order.fulfillment || "Pickup",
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
        <h2>Order #${order.id.slice(-8)} · ${order.fulfillment || "Pickup"}</h2>
        <p><strong>${order.customerName || order.name || "Customer"}</strong> · ${order.phone || order.phoneNumber || "—"}</p>
        <p>${order.address || "Counter pickup"}</p>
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

  const totalOrdersCount = Math.max(1, data?.metrics?.recentOrders || 0);

  return (
    <AdminLayout>
      <div className="admin-page-heading">
        <div><p className="admin-eyebrow">MEKALA STORE MANAGEMENT</p><h1>{heading[0]}</h1><p>{heading[1]}</p></div>
        <button className="admin-refresh-button" onClick={() => setReloadKey((value) => value + 1)} type="button" aria-label="Refresh dashboard">
          <svg viewBox="0 0 24 24" aria-hidden="true"><path d="M20 11a8 8 0 1 0-2.34 5.66M20 4v7h-7" /></svg>
          <span>Refresh</span>
        </button>
      </div>
      {error && <p className="admin-error" role="alert">{error}</p>}
      {notice && <p className="admin-success" role="status">{notice}</p>}
      {loading && <div className="admin-loading"><span className="admin-spinner" />Loading dashboard data…</div>}

      {!loading && section === "overview" && data && (
        <>
          <div className="admin-metrics">
            <MetricCard label="Total revenue" value={formatPrice(data.metrics.totalRevenue || 0)} note={`${formatPrice(data.metrics.collectedRevenue || 0)} collected`} />
            <MetricCard label="Today's orders" value={data.metrics.todayOrders ?? 0} note={`${formatPrice(data.metrics.todayRevenue || 0)} today`} />
            <MetricCard label="Open orders" value={data.metrics.openOrders} note={`${data.metrics.pendingPayments ?? 0} awaiting payment`} />
            <MetricCard label="Total orders" value={data.metrics.recentOrders} note="Orders tracked" />
            <MetricCard label="Catalog products" value={data.metrics.products} note="Available cuts" />
            <MetricCard label="Customers" value={data.metrics.customers} note={`${data.metrics.pendingAdminRequests ?? 0} pending admin requests`} />
          </div>

          <div className="admin-overview-grid">
            <section className="admin-panel">
              <div className="admin-panel-heading">
                <div><h2>Order pipeline</h2><p>Click any status to jump straight to those orders.</p></div>
                <a href="/admin/orders">Open queue →</a>
              </div>
              <div className="admin-pipeline-list">
                {orderStatuses.map(([statusKey, label]) => {
                  const count = data.statusBreakdown?.[statusKey] || 0;
                  const pct = Math.round((count / totalOrdersCount) * 100);
                  return (
                    <a className="admin-pipeline-row" href={`/admin/orders?status=${encodeURIComponent(statusKey)}`} key={statusKey}>
                      <span>{label}</span>
                      <div className="admin-pipeline-bar-track">
                        <div className="admin-pipeline-bar-fill" style={{ width: `${pct}%` }} />
                      </div>
                      <strong>{count}</strong>
                    </a>
                  );
                })}
              </div>
            </section>

            <section className="admin-panel">
              <div className="admin-panel-heading">
                <div><h2>Top selling cuts</h2><p>Highest unit demand across active orders.</p></div>
                <a href="/admin/products">Catalog →</a>
              </div>
              {(data.topProducts || []).length ? (
                <div className="admin-top-products">
                  {data.topProducts.map((item) => (
                    <div className="admin-top-product-row" key={item.id}>
                      <div>
                        <strong>{item.name}</strong>
                        <span>{item.category ? `${item.category} · ` : ""}{item.quantity} units ordered</span>
                      </div>
                      <strong>{formatPrice(item.revenue || 0)}</strong>
                    </div>
                  ))}
                </div>
              ) : (
                <div className="admin-empty">Sales breakdown appears once orders are placed.</div>
              )}
            </section>
          </div>

          <section className="admin-panel">
            <div className="admin-panel-heading"><div><h2>Recent orders</h2><p>Customer details, status controls, and audit trail.</p></div><a href="/admin/orders">View all <span aria-hidden="true">→</span></a></div>
            <OrdersTable orders={data.recentOrders} onStatusChange={handleOrderStatusChange} onPaymentStatusChange={handlePaymentStatusChange} onInspectOrder={setInspectingOrder} updatingOrderId={updatingOrderId} />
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
            <select className="admin-filter" aria-label="Filter orders by fulfillment" value={orderFulfillmentFilter} onChange={(event) => setOrderFulfillmentFilter(event.target.value)}>
              <option value="all">All fulfillment</option>
              <option value="Pickup">Pickup</option>
              <option value="Delivery">Delivery</option>
            </select>
            <input className="admin-filter admin-date-filter" type="date" aria-label="Filter by order date" value={orderDateFilter} onChange={(event) => setOrderDateFilter(event.target.value)} />
            {(orderSearch || orderStatusFilter !== "all" || orderPaymentFilter !== "all" || orderFulfillmentFilter !== "all" || orderDateFilter) && (
              <button
                className="admin-secondary-button"
                type="button"
                onClick={() => {
                  setOrderSearch("");
                  setOrderStatusFilter("all");
                  setOrderPaymentFilter("all");
                  setOrderFulfillmentFilter("all");
                  setOrderDateFilter("");
                }}
              >
                Clear
              </button>
            )}
            <button className="admin-secondary-button" type="button" onClick={exportFilteredOrders}>Export CSV</button>
            <button className="admin-secondary-button" type="button" onClick={printPackingSlips}>Print packing slips</button>
          </div>
          <OrdersTable orders={filteredOrders} onStatusChange={handleOrderStatusChange} onPaymentStatusChange={handlePaymentStatusChange} onInspectOrder={setInspectingOrder} updatingOrderId={updatingOrderId} />
        </section>
      )}

      {!loading && section === "products" && data && (
        <section className="admin-panel">
          <div className="admin-panel-heading">
            <div><h2>Store catalog</h2><p>Manage selling prices, weights, badges, and crossed-out original prices.</p></div>
            <div className="admin-product-heading-actions">
              <span className="admin-count">{filteredProducts.length} of {data.products.length} products</span>
              <button className="admin-primary-button" type="button" onClick={() => setProductDialog({ mode: "add" })}>Add product</button>
            </div>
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
            {(productSearch || productCategoryFilter !== "all") && (
              <button className="admin-secondary-button" type="button" onClick={() => { setProductSearch(""); setProductCategoryFilter("all"); }}>
                Clear
              </button>
            )}
          </div>
          <ProductsTable
            products={filteredProducts}
            onEdit={(product) => setProductDialog({ mode: "edit", product })}
            onDuplicate={(product) => setProductDialog({ mode: "duplicate", product })}
            onDelete={handleDeleteProduct}
            deletingProductId={deletingProductId}
          />
        </section>
      )}

      {!loading && section === "customers" && data && (
        <div className="admin-panel-stack">
          <section className="admin-access-panel">
            <div>
              <p className="admin-eyebrow">TEAM ACCESS</p>
              <h2>Grant administrator access</h2>
              <p>Promote any existing Appwrite account by email so they can sign in to the store dashboard.</p>
            </div>
            <form className="admin-access-form" onSubmit={(event) => { event.preventDefault(); void handleGrantAdmin(grantEmail); }}>
              <label htmlFor="grant-admin-email">Staff email address</label>
              <div>
                <input
                  id="grant-admin-email"
                  type="email"
                  placeholder="staff@example.com"
                  value={grantEmail}
                  onChange={(event) => setGrantEmail(event.target.value)}
                  required
                />
                <button className="admin-primary-button" type="submit" disabled={grantingEmail}>
                  {grantingEmail ? "Granting…" : "Grant admin"}
                </button>
              </div>
            </form>
          </section>

          <section className="admin-panel">
            <div className="admin-panel-heading">
              <div><h2>Admin access requests</h2><p>Approve or reject pending staff access requests directly.</p></div>
              <span className="admin-count">{data.adminRequests.length} shown</span>
            </div>
            <AdminRequestsTable
              requests={data.adminRequests}
              onApprove={(request) => void handleGrantAdmin(request.email, request.uid)}
              onReject={(request) => void handleRejectRequest(request)}
              processingRequestUid={processingRequestUid}
            />
          </section>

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
                          <td><div className="admin-row-buttons"><button className="admin-small-button" type="button" disabled={discount.deleted} onClick={() => setDiscountDialog({ mode: "edit", discount })}>Edit</button><button className="admin-small-button" type="button" disabled={discount.deleted || Boolean(discount.consumedByOrderId) || Boolean(discount.reservedByOrderId)} onClick={() => handleSavePersonalDiscount({ ...discount, active: !discount.active })}>{discount.active ? "Deactivate" : "Activate"}</button><button className="admin-small-button is-danger" type="button" disabled={discount.deleted || Boolean(discount.reservedByOrderId) || deletingDiscountUid === discount.discountId} onClick={() => handleDeletePersonalDiscount(discount)}>{deletingDiscountUid === discount.discountId ? "Removing…" : "Delete"}</button></div></td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            ) : <div className="admin-empty">No personal discounts have been created.</div>}
          </section>

          <section className="admin-panel">
            <div className="admin-panel-heading">
              <div><h2>Customer profiles</h2><p>Search customers, inspect addresses, or enable/disable accounts.</p></div>
              <span className="admin-count">{filteredCustomers.length} of {data.customers.length} shown</span>
            </div>
            <div className="admin-table-toolbar">
              <input
                aria-label="Search customers"
                className="admin-search"
                placeholder="Search customer name, email, phone..."
                value={customerSearch}
                onChange={(event) => setCustomerSearch(event.target.value)}
              />
              <select className="admin-filter" aria-label="Filter customers by account status" value={customerStatusFilter} onChange={(event) => setCustomerStatusFilter(event.target.value)}>
                <option value="all">All accounts</option>
                <option value="active">Active</option>
                <option value="disabled">Disabled</option>
              </select>
            </div>
            <CustomersTable
              customers={filteredCustomers.map((customer) => ({
                ...customer,
                personalDiscounts: (data.personalDiscounts || []).filter((discount) => discount.customerUid === customer.uid),
              }))}
              onInspectCustomer={setInspectingCustomer}
              onToggleStatus={handleToggleCustomerStatus}
              togglingUid={togglingCustomerUid}
            />
          </section>
        </div>
      )}

      {access === "allowed" && productDialog && (
        <ProductEditor
          key={`${productDialog.mode}-${productDialog.product?.id || "new"}`}
          mode={productDialog.mode}
          product={productDialog.product}
          onClose={() => setProductDialog(null)}
          onSave={handleSaveProduct}
        />
      )}
      {access === "allowed" && discountDialog && (
        <PersonalDiscountEditor
          customers={data?.customers || []}
          discount={discountDialog.discount}
          onClose={() => setDiscountDialog(null)}
          onSave={handleSavePersonalDiscount}
        />
      )}
      {access === "allowed" && inspectingOrder && (
        <OrderDetailsModal order={inspectingOrder} onClose={() => setInspectingOrder(null)} />
      )}
      {access === "allowed" && inspectingCustomer && (
        <CustomerDetailsModal
          customer={inspectingCustomer}
          discounts={(data?.personalDiscounts || []).filter((discount) => discount.customerUid === inspectingCustomer.uid)}
          onClose={() => setInspectingCustomer(null)}
        />
      )}
      {access === "allowed" && cancelOrderId && (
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
