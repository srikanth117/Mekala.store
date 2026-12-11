import { useEffect, useState } from "react";
import { getOrderTitle } from "../OrderProgress.jsx";
import { getAdminActionErrorMessage, getAdminOrderAudit } from "../../services/adminService.js";
import { formatPrice } from "../../utils/formatPrice.js";
import { describeCustomization } from "../../utils/productCustomization.js";
import {
  NEXT_PRIMARY_STATUS,
  formatDate,
  formatDateTime,
  formatPaymentLabel,
  formatStatusLabel,
  getPersonalDiscountStatus,
  parseCsvRows,
  printOrderInvoice,
} from "./adminHelpers.js";

export function ProductEditorModal({ product, categories = [], mode = "add", onClose, onSave }) {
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
  const previewDiscount =
    Number(form.originalPrice) > Number(form.price) && Number(form.price) > 0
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
          <div>
            <p className="admin-eyebrow">{editing ? "EDIT CATALOG ITEM" : "NEW CATALOG ITEM"}</p>
            <h3 id="admin-product-form-title">{editing ? "Edit Product" : "Add Product"}</h3>
          </div>
          <button className="admin-icon-button" type="button" aria-label="Close product form" disabled={saving} onClick={onClose}>×</button>
        </div>
        <div className="admin-form-grid">
          <label>
            Product Name
            <input name="name" value={form.name} onChange={updateField} maxLength="100" required />
          </label>
          <label>
            Category
            <select name="category" value={form.category} onChange={updateField}>
              {[...new Set(["Goat", "Sheep", "Mutton", ...categories, product?.category].filter(Boolean))].map((category) => (
                <option key={category} value={category}>{category}</option>
              ))}
            </select>
          </label>
          <label>
            Weight / Pack
            <input name="weight" value={form.weight} onChange={updateField} maxLength="20" placeholder="500 g or 1 kg" required />
          </label>
          <label>
            Selling Price (₹)
            <input name="price" type="number" min="0.01" max="10000000" step="0.01" value={form.price} onChange={updateField} required />
          </label>
          <label>
            Original Price (₹)
            <input name="originalPrice" type="number" min="0.01" max="10000000" step="0.01" value={form.originalPrice} onChange={updateField} placeholder="Optional; shown crossed out" />
          </label>
          <label>
            Badge
            <input name="badge" value={form.badge} onChange={updateField} maxLength="40" placeholder="e.g. BUTCHER'S PICK" />
          </label>
          <label className="admin-form-wide">
            Image URL (HTTPS)
            <input name="image" type="url" value={form.image} onChange={updateField} maxLength="500" required />
          </label>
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
          <label className="admin-form-wide">
            Description
            <textarea name="description" value={form.description} onChange={updateField} maxLength="500" rows="3" required />
          </label>
        </div>
        {formError && <p className="admin-error" role="alert">{formError}</p>}
        <div className="admin-form-actions">
          <button className="admin-secondary-button" type="button" disabled={saving} onClick={onClose}>Cancel</button>
          <button className="admin-primary-button" type="submit" disabled={saving}>{saving ? "Saving…" : editing ? "Save Changes" : "Add Product"}</button>
        </div>
      </form>
    </div>
  );
}

export function CsvImportModal({ categories = [], onClose, onImport }) {
  const [parsedRows, setParsedRows] = useState([]);
  const [importing, setImporting] = useState(false);
  const [error, setError] = useState("");
  const allowedCategories = new Set(["Goat", "Sheep", "Mutton", ...categories]);

  function handleFile(event) {
    const file = event.target.files?.[0];
    if (!file) return;
    setError("");
    const reader = new FileReader();
    reader.onload = () => {
      try {
        const rows = parseCsvRows(String(reader.result || ""));
        if (rows.length < 2) {
          setError("CSV needs a header row and at least one product row.");
          return;
        }
        const headers = rows[0].map((col) => col.toLowerCase().trim());
        const idx = (names) => headers.findIndex((header) => names.includes(header));
        const nameIdx = idx(["name", "product", "product name"]);
        const catIdx = idx(["category"]);
        const weightIdx = idx(["weight", "pack"]);
        const priceIdx = idx(["price", "selling price"]);
        const origIdx = idx(["originalprice", "original price", "mrp"]);
        const imgIdx = idx(["image", "image url"]);
        const descIdx = idx(["description", "desc"]);
        const badgeIdx = idx(["badge"]);

        if (nameIdx < 0 || priceIdx < 0) {
          setError("CSV must include at least 'name' and 'price' columns.");
          return;
        }

        const items = rows.slice(1).map((row, lineIdx) => {
          const name = row[nameIdx] || "";
          const category = allowedCategories.has(row[catIdx]) ? row[catIdx] : "Goat";
          const weight = row[weightIdx] || "500 g";
          const price = Number(row[priceIdx] || 0);
          const originalPrice = origIdx >= 0 && row[origIdx] ? Number(row[origIdx]) : null;
          const image = row[imgIdx] || "https://images.unsplash.com/photo-1607623814075-e51df1bdc82f?auto=format&fit=crop&w=700&q=80";
          const description = row[descIdx] || `${name} (${weight}) prepared fresh at Mekala.Store.`;
          const badge = badgeIdx >= 0 ? row[badgeIdx] || "" : "";
          const slug = name.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "");
          return {
            id: `${slug.slice(0, 24) || "cut"}-${Date.now().toString(36)}-${lineIdx}`,
            name,
            category,
            weight,
            price,
            ...(originalPrice && originalPrice > price ? { originalPrice } : {}),
            image,
            description,
            ...(badge ? { badge } : {}),
          };
        }).filter((item) => item.name && item.price > 0);

        if (!items.length) {
          setError("No valid product rows found in this CSV.");
          return;
        }
        setParsedRows(items);
      } catch {
        setError("Could not parse the CSV file.");
      }
    };
    reader.readAsText(file);
  }

  async function confirmImport() {
    setImporting(true);
    setError("");
    try {
      await onImport(parsedRows);
    } catch (err) {
      setError(getAdminActionErrorMessage(err, "Import failed."));
    } finally {
      setImporting(false);
    }
  }

  return (
    <div className="admin-modal-overlay" onMouseDown={(event) => { if (event.target === event.currentTarget && !importing) onClose(); }}>
      <div className="admin-product-form" role="dialog" aria-modal="true" aria-labelledby="csv-import-title">
        <div className="admin-form-heading">
          <div>
            <p className="admin-eyebrow">BULK CATALOG IMPORT</p>
            <h3 id="csv-import-title">Import Products CSV</h3>
          </div>
          <button className="admin-icon-button" type="button" onClick={onClose} disabled={importing} aria-label="Close">×</button>
        </div>
        <p className="admin-modal-subcopy">
          Upload a CSV with columns: <code>name, category, weight, price, originalPrice, badge, image, description</code>.
        </p>
        <div className="admin-file-drop">
          <input type="file" accept=".csv,text/csv" onChange={handleFile} disabled={importing} />
        </div>
        {error && <p className="admin-error" style={{ marginTop: 12 }}>{error}</p>}
        {parsedRows.length > 0 && (
          <div className="admin-table-wrap" style={{ marginTop: 14, maxHeight: 240, border: "1px solid var(--admin-line)", borderRadius: 8 }}>
            <table className="admin-table">
              <thead><tr><th>Name</th><th>Category</th><th>Weight</th><th>Price</th></tr></thead>
              <tbody>
                {parsedRows.map((item) => (
                  <tr key={item.id}>
                    <td><strong>{item.name}</strong></td>
                    <td>{item.category}</td>
                    <td>{item.weight}</td>
                    <td>{formatPrice(item.price)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
        <div className="admin-form-actions">
          <button className="admin-secondary-button" type="button" onClick={onClose} disabled={importing}>Cancel</button>
          <button className="admin-primary-button" type="button" disabled={importing || !parsedRows.length} onClick={confirmImport}>
            {importing ? "Importing…" : `Import ${parsedRows.length} Products`}
          </button>
        </div>
      </div>
    </div>
  );
}

export function OrderDetailsModal({ order, storeSettings, onStatusChange, onPaymentStatusChange, updatingOrderId, onClose }) {
  const [audit, setAudit] = useState([]);
  const [auditLoading, setAuditLoading] = useState(true);
  const [auditError, setAuditError] = useState("");
  const nextStep = NEXT_PRIMARY_STATUS[order.status || "pending_confirmation"];

  useEffect(() => {
    let active = true;
    setAuditLoading(true);
    setAuditError("");
    getAdminOrderAudit(order.id)
      .then((history) => { if (active) setAudit(history); })
      .catch((error) => { if (active) setAuditError(getAdminActionErrorMessage(error, "Could not load audit trail.")); })
      .finally(() => { if (active) setAuditLoading(false); });
    return () => { active = false; };
  }, [order.id, order.status, order.paymentStatus]);

  return (
    <div className="admin-modal-overlay" onMouseDown={(event) => { if (event.target === event.currentTarget) onClose(); }}>
      <div className="admin-product-form admin-modal-wide" role="dialog" aria-modal="true" aria-labelledby="order-detail-title">
        <div className="admin-form-heading">
          <div>
            <p className="admin-eyebrow">ORDER #{String(order.id).slice(-8)}</p>
            <h3 id="order-detail-title">{getOrderTitle(order)}</h3>
          </div>
          <div className="admin-row-buttons">
            <button className="admin-secondary-button" type="button" onClick={() => printOrderInvoice(order, storeSettings)}>
              Print Invoice
            </button>
            <button className="admin-icon-button" type="button" aria-label="Close order details" onClick={onClose}>×</button>
          </div>
        </div>

        {(nextStep || order.paymentStatus !== "collected") && !["completed", "cancelled"].includes(order.status) && (
          <div className="admin-quick-action-strip">
            <span>Quick Actions:</span>
            {nextStep && onStatusChange && (
              <button
                className="admin-primary-button"
                type="button"
                disabled={updatingOrderId === order.id}
                onClick={() => onStatusChange(order.id, nextStep.status)}
              >
                {updatingOrderId === order.id ? "Updating…" : `${nextStep.label} Order`}
              </button>
            )}
            {order.paymentStatus !== "collected" && onPaymentStatusChange && (
              <button
                className="admin-secondary-button"
                type="button"
                disabled={updatingOrderId === order.id}
                onClick={() => onPaymentStatusChange(order.id, order.status || "pending_confirmation", "collected")}
              >
                Mark Payment Collected
              </button>
            )}
            {onStatusChange && !["delivered", "out_for_delivery"].includes(order.status) && (
              <button
                className="admin-small-button is-danger"
                type="button"
                disabled={updatingOrderId === order.id}
                onClick={() => onStatusChange(order.id, "cancelled")}
              >
                Cancel Order
              </button>
            )}
          </div>
        )}

        <div className="admin-detail-grid">
          <div className="admin-detail-box">
            <span>Customer</span>
            <strong>{order.customerName || order.name || "Customer"}</strong>
            <p>{order.phone || order.phoneNumber || "No phone"} · {order.email || "No email"}</p>
          </div>
          <div className="admin-detail-box">
            <span>Fulfillment &amp; Schedule</span>
            <strong>{order.fulfillment || "Pickup"} · {formatStatusLabel(order.status)}</strong>
            <p>Delivery date: {formatDate(order.deliveryDate)} · Placed: {formatDateTime(order.createdAt)}</p>
          </div>
          <div className="admin-detail-box">
            <span>Delivery / Pickup Address</span>
            <p>{order.address || "Counter pickup"}</p>
          </div>
          <div className="admin-detail-box">
            <span>Payment</span>
            <strong>{formatPrice(order.total || 0)} · {formatPaymentLabel(order.paymentStatus)}</strong>
            <p>Method: {(order.paymentMethod || "COD").toUpperCase()}{order.upiTransactionId ? ` · Ref: ${order.upiTransactionId}` : ""}</p>
          </div>
        </div>

        <div className="admin-detail-box">
          <span>Order Items</span>
          {(order.items || []).map((item, index) => (
            <p key={`${item.id || item.name}-${index}`}>
              <strong>{item.name}</strong> ({item.weight || "—"}) × {item.quantity || 1} —{" "}
              {formatPrice(item.lineTotal ?? Number(item.price || 0) * Number(item.quantity || 1))}
              {item.customization && <small className="admin-cell-subtitle">{describeCustomization(item.customization)}</small>}
            </p>
          ))}
          {Number(order.discountAmount || order.discount || 0) > 0 && (
            <p>
              <strong>Discount applied:</strong> −{formatPrice(order.discountAmount || order.discount)} ({order.discountLabel || order.couponCode || "Reward / offer"})
            </p>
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
                  <strong>{formatStatusLabel(entry.fromStatus)} → {formatStatusLabel(entry.toStatus)}</strong> · Payment: {formatPaymentLabel(entry.paymentStatus)}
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

export function CancelOrderModal({ orderId, onClose, onConfirm }) {
  const [reason, setReason] = useState("");
  const [submitting, setSubmitting] = useState(false);
  const quickReasons = [
    "Customer requested cancellation",
    "Cut out of stock for selected date",
    "Unable to reach customer by phone",
    "Duplicate order placed",
  ];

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
          <div>
            <p className="admin-eyebrow">CANCEL ORDER #{String(orderId).slice(-8)}</p>
            <h3 id="cancel-order-title">Enter Cancellation Reason</h3>
          </div>
          <button className="admin-icon-button" type="button" aria-label="Close cancel modal" disabled={submitting} onClick={onClose}>×</button>
        </div>
        <div className="admin-chip-row">
          {quickReasons.map((preset) => (
            <button key={preset} type="button" className="admin-preset-chip" onClick={() => setReason(preset)}>
              {preset}
            </button>
          ))}
        </div>
        <div className="admin-form-grid">
          <label className="admin-form-wide">
            Reason shown on order audit
            <textarea value={reason} onChange={(event) => setReason(event.target.value)} maxLength="300" rows="3" placeholder="Out of stock, customer requested cancellation, etc." required />
          </label>
        </div>
        <div className="admin-form-actions">
          <button className="admin-secondary-button" type="button" disabled={submitting} onClick={onClose}>Keep Order</button>
          <button className="admin-primary-button" type="submit" disabled={submitting || !reason.trim()}>{submitting ? "Cancelling…" : "Confirm Cancellation"}</button>
        </div>
      </form>
    </div>
  );
}

export function CustomerDetailsModal({ customer, discounts = [], orders = [], onAddDiscount, onClose }) {
  return (
    <div className="admin-modal-overlay" onMouseDown={(event) => { if (event.target === event.currentTarget) onClose(); }}>
      <div className="admin-product-form admin-modal-wide" role="dialog" aria-modal="true" aria-labelledby="customer-detail-title">
        <div className="admin-form-heading">
          <div>
            <p className="admin-eyebrow">CUSTOMER ACCOUNT</p>
            <h3 id="customer-detail-title">{customer.displayName || customer.email || "Customer"}</h3>
          </div>
          <div className="admin-row-buttons">
            {onAddDiscount && (
              <button className="admin-primary-button" type="button" onClick={() => onAddDiscount(customer)}>+ Discount</button>
            )}
            <button className="admin-icon-button" type="button" aria-label="Close customer details" onClick={onClose}>×</button>
          </div>
        </div>

        <div className="admin-detail-grid">
          <div className="admin-detail-box">
            <span>Contact</span>
            <strong>{customer.phoneNumber || "No phone"}</strong>
            <p>{customer.email || "No email"}</p>
            <p>Joined: {formatDate(customer.createdAt)}</p>
          </div>
          <div className="admin-detail-box">
            <span>Orders &amp; Rewards</span>
            <strong>
              {customer.totalOrders ?? orders.length} orders ({customer.completedOrders || 0} completed) · {formatPrice(customer.totalSpending || 0)}
            </strong>
            <p>Loyalty tier: {customer.pendingReward || "—"}</p>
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

        {orders.length > 0 && (
          <div className="admin-detail-box" style={{ marginTop: 12 }}>
            <span>Recent Orders ({orders.length})</span>
            {orders.slice(0, 6).map((order) => (
              <p key={order.id}>
                <strong>#{String(order.id).slice(-8)}</strong> · {formatDate(order.createdAt)} · {formatStatusLabel(order.status)} · <strong>{formatPrice(order.total || 0)}</strong>
              </p>
            ))}
          </div>
        )}
      </div>
    </div>
  );
}

export function PersonalDiscountModal({ customers = [], discount, initialCustomerUid = "", onClose, onSave }) {
  const [saving, setSaving] = useState(false);
  const [formError, setFormError] = useState("");
  const [form, setForm] = useState(() => ({
    discountId: discount?.discountId || "",
    customerUid: discount?.customerUid || initialCustomerUid || "",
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
      <form
        className="admin-product-form"
        onSubmit={async (event) => {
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
        }}
        role="dialog"
        aria-modal="true"
        aria-labelledby="personal-discount-title"
      >
        <div className="admin-form-heading">
          <div>
            <p className="admin-eyebrow">SELECTED CUSTOMER SPECIAL</p>
            <h3 id="personal-discount-title">{discount ? "Edit Personal Discount" : "Add Personal Discount"}</h3>
          </div>
          <button className="admin-icon-button" type="button" aria-label="Close discount form" disabled={saving} onClick={onClose}>×</button>
        </div>
        <div className="admin-form-grid">
          <label className="admin-form-wide">
            Customer
            <select
              name="customerUid"
              value={form.customerUid}
              disabled={Boolean(discount)}
              onChange={(event) => setForm((current) => ({ ...current, customerUid: event.target.value }))}
              required
            >
              <option value="">Select customer</option>
              {customers.map((customer) => (
                <option key={customer.uid} value={customer.uid}>
                  {customer.displayName || customer.email || "Customer"} — {customer.phoneNumber || customer.uid}
                </option>
              ))}
            </select>
          </label>
          <label className="admin-form-wide">
            Offer Title
            <input value={form.title} maxLength="80" placeholder="VIP customer offer" onChange={(event) => setForm((current) => ({ ...current, title: event.target.value }))} required />
          </label>
          <label className="admin-form-wide">
            Description
            <textarea value={form.description} maxLength="500" placeholder="Conditions and offer details" onChange={(event) => setForm((current) => ({ ...current, description: event.target.value }))} />
          </label>
          <label>
            Discount Type
            <select value={form.discountType} onChange={(event) => setForm((current) => ({ ...current, discountType: event.target.value }))}>
              <option value="percentage">Percentage (%)</option>
              <option value="fixed">Fixed amount (₹)</option>
            </select>
          </label>
          <label>
            {form.discountType === "percentage" ? "Discount Percent" : "Discount Amount (₹)"}
            <input
              type="number"
              min="1"
              max={form.discountType === "percentage" ? 90 : 10000000}
              step={form.discountType === "percentage" ? "1" : "0.01"}
              value={form.discountValue}
              onChange={(event) => setForm((current) => ({ ...current, discountValue: Number(event.target.value) }))}
              required
            />
          </label>
          <label>
            Minimum Order (₹)
            <input type="number" min="0" max="10000000" step="0.01" value={form.minimumOrderAmount} onChange={(event) => setForm((current) => ({ ...current, minimumOrderAmount: Number(event.target.value) }))} />
          </label>
          <label>
            Maximum Discount (₹)
            <input type="number" min="0" max="10000000" step="0.01" value={form.maximumDiscountAmount} onChange={(event) => setForm((current) => ({ ...current, maximumDiscountAmount: Number(event.target.value) }))} />
          </label>
          <label>
            Start Date
            <input type="date" value={form.startsAt} onChange={(event) => setForm((current) => ({ ...current, startsAt: event.target.value }))} />
          </label>
          <label>
            Expiry Date
            <input type="date" value={form.expiresAt} onChange={(event) => setForm((current) => ({ ...current, expiresAt: event.target.value }))} />
          </label>
          <label className="admin-form-wide">
            Status
            <select value={form.active ? "active" : "inactive"} onChange={(event) => setForm((current) => ({ ...current, active: event.target.value === "active" }))}>
              <option value="active">Active</option>
              <option value="inactive">Inactive</option>
            </select>
          </label>
        </div>
        {formError && <p className="admin-error" role="alert">{formError}</p>}
        <div className="admin-form-actions">
          <button className="admin-secondary-button" type="button" disabled={saving} onClick={onClose}>Cancel</button>
          <button className="admin-primary-button" type="submit" disabled={saving || !form.customerUid}>{saving ? "Saving…" : "Save Discount"}</button>
        </div>
      </form>
    </div>
  );
}

export function StockAdjustModal({ product, currentStock, saving, onClose, onSave }) {
  const [form, setForm] = useState({
    sku: currentStock?.sku || "",
    availableStock: currentStock?.availableStock ?? 0,
    threshold: currentStock?.threshold ?? 5,
    note: "",
  });

  function adjustBy(delta) {
    setForm((curr) => ({ ...curr, availableStock: Math.max(0, Number(curr.availableStock || 0) + delta) }));
  }

  return (
    <div className="admin-modal-overlay" onMouseDown={(event) => { if (event.target === event.currentTarget && !saving) onClose(); }}>
      <form
        className="admin-product-form"
        onSubmit={(event) => {
          event.preventDefault();
          onSave(form);
        }}
        role="dialog"
        aria-modal="true"
      >
        <div className="admin-form-heading">
          <div>
            <p className="admin-eyebrow">STOCK MANAGEMENT</p>
            <h3>{product.name}</h3>
          </div>
          <button className="admin-icon-button" type="button" onClick={onClose} disabled={saving} aria-label="Close">×</button>
        </div>
        <div className="admin-chip-row">
          <span>Quick adjust:</span>
          {[-5, -1, +1, +5, +10, +25].map((delta) => (
            <button key={delta} type="button" className="admin-preset-chip" onClick={() => adjustBy(delta)}>
              {delta > 0 ? `+${delta}` : delta}
            </button>
          ))}
        </div>
        <div className="admin-form-grid">
          <label>
            SKU
            <input value={form.sku} maxLength="64" placeholder="e.g. MK-GOAT-500" onChange={(event) => setForm({ ...form, sku: event.target.value })} />
          </label>
          <label>
            Available Stock (units)
            <input type="number" min="0" max="1000000" step="1" value={form.availableStock} onChange={(event) => setForm({ ...form, availableStock: event.target.value })} required />
          </label>
          <label>
            Low-Stock Threshold
            <input type="number" min="0" max="1000000" step="1" value={form.threshold} onChange={(event) => setForm({ ...form, threshold: event.target.value })} required />
          </label>
          <label className="admin-form-wide">
            Adjustment Note
            <input value={form.note} maxLength="300" onChange={(event) => setForm({ ...form, note: event.target.value })} placeholder="Morning batch restock, manual count, etc." />
          </label>
        </div>
        <div className="admin-form-actions">
          <button className="admin-secondary-button" type="button" onClick={onClose} disabled={saving}>Cancel</button>
          <button className="admin-primary-button" type="submit" disabled={saving}>{saving ? "Saving…" : "Save Stock"}</button>
        </div>
      </form>
    </div>
  );
}

export function TrackingUpdateModal({ order, currentTracking, saving, onClose, onSave }) {
  const [form, setForm] = useState({
    courier: currentTracking?.courier || "",
    trackingNumber: currentTracking?.trackingNumber || "",
    estimatedDelivery: currentTracking?.estimatedDelivery || order.deliveryDate || "",
    notes: currentTracking?.notes || "",
    nextStatus: order.status || "pending_confirmation",
  });

  return (
    <div className="admin-modal-overlay" onMouseDown={(event) => { if (event.target === event.currentTarget && !saving) onClose(); }}>
      <form
        className="admin-product-form"
        onSubmit={(event) => {
          event.preventDefault();
          onSave(form);
        }}
        role="dialog"
        aria-modal="true"
      >
        <div className="admin-form-heading">
          <div>
            <p className="admin-eyebrow">DISPATCH &amp; TRACKING · #{String(order.id).slice(-8)}</p>
            <h3>Update Delivery Tracking</h3>
          </div>
          <button className="admin-icon-button" type="button" onClick={onClose} disabled={saving} aria-label="Close">×</button>
        </div>
        <div className="admin-form-grid">
          <label>
            Courier / Rider Name
            <input value={form.courier} maxLength="80" placeholder="Store Rider / Dunzo / Porter" onChange={(event) => setForm({ ...form, courier: event.target.value })} required />
          </label>
          <label>
            Tracking Number / Contact
            <input value={form.trackingNumber} maxLength="80" placeholder="TRK-1042 or Rider Phone" onChange={(event) => setForm({ ...form, trackingNumber: event.target.value })} />
          </label>
          <label>
            Estimated Delivery Date
            <input type="date" value={form.estimatedDelivery} onChange={(event) => setForm({ ...form, estimatedDelivery: event.target.value })} />
          </label>
          <label>
            Current Status
            <input value={formatStatusLabel(order.status)} disabled />
          </label>
          <label className="admin-form-wide">
            Dispatch Notes
            <textarea rows="2" value={form.notes} maxLength="250" placeholder="Packed in insulated chiller bag..." onChange={(event) => setForm({ ...form, notes: event.target.value })} />
          </label>
        </div>
        <div className="admin-form-actions">
          <button className="admin-secondary-button" type="button" onClick={onClose} disabled={saving}>Cancel</button>
          <button className="admin-primary-button" type="submit" disabled={saving}>{saving ? "Saving…" : "Save Tracking"}</button>
        </div>
      </form>
    </div>
  );
}
