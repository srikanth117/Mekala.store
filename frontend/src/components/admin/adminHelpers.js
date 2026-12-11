import { formatPrice } from "../../utils/formatPrice.js";
import { describeCustomization } from "../../utils/productCustomization.js";

export const ORDER_STATUSES = [
  ["pending_confirmation", "Pending Confirmation"],
  ["confirmed", "Confirmed"],
  ["preparing", "Preparing"],
  ["ready", "Ready"],
  ["out_for_delivery", "Out For Delivery"],
  ["delivered", "Delivered"],
  ["completed", "Completed"],
  ["cancelled", "Cancelled"],
];

export const ALLOWED_ORDER_STATUSES = {
  pending_confirmation: ["pending_confirmation", "confirmed", "cancelled"],
  pending: ["pending", "confirmed", "cancelled"],
  awaiting_confirmation: ["awaiting_confirmation", "confirmed", "cancelled"],
  confirmed: ["confirmed", "preparing", "cancelled"],
  preparing: ["preparing", "ready", "cancelled"],
  ready: ["ready", "out_for_delivery", "cancelled"],
  out_for_delivery: ["out_for_delivery", "delivered", "cancelled"],
  delivered: ["delivered", "completed"],
  completed: ["completed"],
  cancelled: ["cancelled"],
};

export const NEXT_PRIMARY_STATUS = {
  pending_confirmation: { status: "confirmed", label: "Confirm" },
  pending: { status: "confirmed", label: "Confirm" },
  awaiting_confirmation: { status: "confirmed", label: "Confirm" },
  confirmed: { status: "preparing", label: "Prepare" },
  preparing: { status: "ready", label: "Mark Ready" },
  ready: { status: "out_for_delivery", label: "Dispatch" },
  out_for_delivery: { status: "delivered", label: "Mark Delivered" },
  delivered: { status: "completed", label: "Complete" },
};

export const PAYMENT_STATUS_OPTIONS = [
  ["due", "Due"],
  ["pending", "Pending Verification"],
  ["collected", "Collected"],
  ["failed", "Failed"],
  ["refunded", "Refunded"],
];

export function formatStatusLabel(status) {
  if (!status) return "Pending Confirmation";
  const found = ORDER_STATUSES.find(([value]) => value === status);
  if (found) return found[1];
  return String(status)
    .replace(/_/g, " ")
    .replace(/\b\w/g, (char) => char.toUpperCase());
}

export function formatPaymentLabel(status) {
  if (!status) return "Due";
  const found = PAYMENT_STATUS_OPTIONS.find(([value]) => value === status);
  return found ? found[1] : String(status).replace(/_/g, " ");
}

export function toDateObj(value) {
  if (!value) return null;
  const date = new Date(typeof value?.toDate === "function" ? value.toDate() : value);
  return Number.isNaN(date.getTime()) ? null : date;
}

export function formatDate(value) {
  const date = toDateObj(value);
  if (!date) return "—";
  return date.toLocaleDateString("en-IN", { day: "2-digit", month: "short", year: "numeric" });
}

export function formatDateTime(value) {
  const date = toDateObj(value);
  if (!date) return "—";
  return date.toLocaleString("en-IN", {
    day: "2-digit",
    month: "short",
    year: "numeric",
    hour: "numeric",
    minute: "2-digit",
  });
}

export function toIsoDateOnly(value) {
  const date = toDateObj(value);
  if (!date) return "";
  return new Intl.DateTimeFormat("en-CA", {
    timeZone: "Asia/Kolkata",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).format(date);
}

export function getTodayIst() {
  return new Intl.DateTimeFormat("en-CA", {
    timeZone: "Asia/Kolkata",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).format(new Date());
}

export function getPersonalDiscountStatus(discount) {
  if (discount.consumedByOrderId || discount.status === "used") return "used";
  if (discount.reservedByOrderId) return "payment pending";
  const today = getTodayIst();
  if (discount.status === "expired" || (discount.expiresAt && discount.expiresAt < today)) return "expired";
  if (
    discount.deleted
    || discount.active === false
    || discount.status === "inactive"
    || (discount.startsAt && discount.startsAt > today)
  ) {
    return "inactive";
  }
  return "active";
}

export function getStockState(product, inventoryRecords = []) {
  const record = inventoryRecords.find((item) => item.productId === product.id);
  if (!record) {
    return {
      tracked: false,
      state: "untracked",
      label: "Untracked",
      quantity: 0,
      threshold: 5,
      sku: "",
      value: 0,
    };
  }
  const quantity = Number(record.availableStock || 0);
  const threshold = Number(record.threshold ?? 5);
  const state = quantity === 0 ? "out_of_stock" : quantity <= threshold ? "low_stock" : "in_stock";
  const label = quantity === 0 ? "Out of Stock" : quantity <= threshold ? `Low (${quantity})` : `In Stock (${quantity})`;
  return {
    tracked: true,
    state,
    label,
    quantity,
    threshold,
    sku: record.sku || "",
    value: Number(product.price || 0) * quantity,
    record,
  };
}

export function exportCsv(filename, rows) {
  const quote = (value) => `"${String(value ?? "").replace(/"/g, '""')}"`;
  const csv = rows.map((row) => row.map(quote).join(",")).join("\r\n");
  const url = URL.createObjectURL(new Blob([csv], { type: "text/csv;charset=utf-8" }));
  const link = document.createElement("a");
  link.href = url;
  link.download = filename;
  link.click();
  URL.revokeObjectURL(url);
}

function escapeHtml(value) {
  return String(value ?? "")
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replaceAll('"', "&quot;");
}

export function printOrderInvoice(order, storeSettings = {}) {
  const printWindow = window.open("", "_blank", "width=860,height=780");
  if (!printWindow) return;

  const storeName = storeSettings?.storeName || "Mekala.Store";
  const tagline = storeSettings?.tagline || "Fresh Sheep & Goat Butcher";
  const storeAddress = storeSettings?.address || "Opposite Yellamma Temple, Indiramma Colony, Siddipet, Telangana";
  const storePhone = storeSettings?.supportPhone || "+91 7799272575";
  const storeEmail = storeSettings?.supportEmail || "srikanthmekala500@gmail.com";
  const gstin = storeSettings?.taxRegistration || "";

  const itemsHtml = (order.items || [])
    .map((item) => {
      const qty = Number(item.quantity || 1);
      const unitPrice = Number(item.price || 0);
      const lineTotal = Number(item.lineTotal ?? unitPrice * qty);
      const customization = describeCustomization(item.customization);
      return `
        <tr>
          <td><strong>${escapeHtml(item.name || "Cut")}</strong><div class="sub">${escapeHtml(item.weight || "Standard pack")}</div>${customization ? `<div class="sub">${escapeHtml(customization)}</div>` : ""}</td>
          <td>${qty}</td>
          <td>${escapeHtml(formatPrice(unitPrice))}</td>
          <td class="right">${escapeHtml(formatPrice(lineTotal))}</td>
        </tr>
      `;
    })
    .join("");

  const discountAmt = Number(order.discountAmount || order.discount || 0);
  const shippingAmt = Number(order.shippingCharge || 0);
  const taxAmt = Number(order.taxAmount || 0);
  const subtotalAmt = Number(order.subtotal || order.total || 0);

  printWindow.document.write(`<!doctype html>
<html>
<head>
  <meta charset="utf-8" />
  <title>Invoice #${escapeHtml(String(order.id).slice(-8))}</title>
  <style>
    * { box-sizing: border-box; }
    body { margin: 0; padding: 32px; font-family: "DM Sans", -apple-system, BlinkMacSystemFont, "Segoe UI", sans-serif; color: #1e293b; background: #fff; }
    .invoice { max-width: 740px; margin: 0 auto; border: 1px solid #e2e8f0; border-radius: 12px; padding: 28px; }
    .head { display: flex; justify-content: space-between; align-items: flex-start; border-bottom: 1px solid #e2e8f0; padding-bottom: 18px; margin-bottom: 20px; }
    .brand { font-size: 22px; font-weight: 800; color: #8b2426; margin: 0 0 4px; }
    .muted { color: #64748b; font-size: 12px; line-height: 1.5; margin: 0; }
    .meta { text-align: right; }
    .meta h2 { margin: 0 0 4px; font-size: 18px; color: #0f172a; }
    .grid { display: grid; grid-template-columns: 1fr 1fr; gap: 16px; margin-bottom: 22px; }
    .box { background: #f8fafc; border: 1px solid #e2e8f0; border-radius: 8px; padding: 12px 14px; }
    .box label { display: block; font-size: 10px; font-weight: 700; letter-spacing: .08em; text-transform: uppercase; color: #64748b; margin-bottom: 4px; }
    .box p { margin: 2px 0; font-size: 12px; }
    table { width: 100%; border-collapse: collapse; margin-bottom: 18px; }
    th { text-align: left; font-size: 10px; text-transform: uppercase; letter-spacing: .08em; color: #64748b; border-bottom: 1px solid #e2e8f0; padding: 10px 8px; }
    td { padding: 11px 8px; border-bottom: 1px solid #f1f5f9; font-size: 12px; vertical-align: top; }
    .sub { color: #64748b; font-size: 11px; margin-top: 2px; }
    .right { text-align: right; }
    .totals { width: 280px; margin-left: auto; }
    .totals-row { display: flex; justify-content: space-between; padding: 5px 0; font-size: 12px; color: #475569; }
    .totals-row.grand { border-top: 1px solid #cbd5e1; margin-top: 6px; padding-top: 10px; font-size: 15px; font-weight: 800; color: #0f172a; }
    .foot { margin-top: 26px; padding-top: 14px; border-top: 1px dashed #cbd5e1; text-align: center; font-size: 11px; color: #64748b; }
    @media print { body { padding: 0; } .invoice { border: 0; } }
  </style>
</head>
<body>
  <div class="invoice">
    <div class="head">
      <div>
        <h1 class="brand">${escapeHtml(storeName)}</h1>
        <p class="muted">${escapeHtml(tagline)}</p>
        <p class="muted">${escapeHtml(storeAddress)}</p>
        <p class="muted">${escapeHtml(storePhone)} · ${escapeHtml(storeEmail)}${gstin ? ` · GSTIN: ${escapeHtml(gstin)}` : ""}</p>
      </div>
      <div class="meta">
        <h2>TAX INVOICE</h2>
        <p class="muted">Order #${escapeHtml(String(order.id).slice(-8))}</p>
        <p class="muted">Placed: ${escapeHtml(formatDateTime(order.createdAt))}</p>
        <p class="muted">Status: ${escapeHtml(formatStatusLabel(order.status))}</p>
      </div>
    </div>
    <div class="grid">
      <div class="box">
        <label>Billed / Delivered To</label>
        <p><strong>${escapeHtml(order.customerName || order.name || "Customer")}</strong></p>
        <p>${escapeHtml(order.phone || order.phoneNumber || "—")}</p>
        <p>${escapeHtml(order.email || "")}</p>
        <p>${escapeHtml(order.address || "Counter Pickup")}</p>
      </div>
      <div class="box">
        <label>Fulfillment &amp; Payment</label>
        <p><strong>${escapeHtml(order.fulfillment || "Pickup")}</strong> · Delivery: ${escapeHtml(formatDate(order.deliveryDate))}</p>
        <p>Method: ${escapeHtml((order.paymentMethod || "COD").toUpperCase())}</p>
        <p>Payment Status: <strong>${escapeHtml(formatPaymentLabel(order.paymentStatus))}</strong></p>
      </div>
    </div>
    <table>
      <thead><tr><th>Item</th><th>Qty</th><th>Unit Price</th><th class="right">Amount</th></tr></thead>
      <tbody>${itemsHtml}</tbody>
    </table>
    <div class="totals">
      <div class="totals-row"><span>Subtotal</span><span>${escapeHtml(formatPrice(subtotalAmt))}</span></div>
      ${discountAmt > 0 ? `<div class="totals-row"><span>Discount</span><span>-${escapeHtml(formatPrice(discountAmt))}</span></div>` : ""}
      ${shippingAmt > 0 ? `<div class="totals-row"><span>Shipping</span><span>${escapeHtml(formatPrice(shippingAmt))}</span></div>` : ""}
      ${taxAmt > 0 ? `<div class="totals-row"><span>${escapeHtml(storeSettings?.taxLabel || "Tax")}</span><span>${escapeHtml(formatPrice(taxAmt))}</span></div>` : ""}
      <div class="totals-row grand"><span>Total</span><span>${escapeHtml(formatPrice(order.total || 0))}</span></div>
    </div>
    <div class="foot">Thank you for choosing ${escapeHtml(storeName)}! Freshness &amp; honest counter weights guaranteed.</div>
  </div>
</body>
</html>`);
  printWindow.document.close();
  printWindow.focus();
  printWindow.print();
}

export function printPackingSlips(orders = []) {
  const printWindow = window.open("", "_blank", "width=900,height=700");
  if (!printWindow) return;
  const slips = orders
    .map(
      (order) => `
      <section>
        <h2>Order #${escapeHtml(String(order.id).slice(-8))} · ${escapeHtml(order.fulfillment || "Pickup")}</h2>
        <p><strong>${escapeHtml(order.customerName || order.name || "Customer")}</strong> · ${escapeHtml(order.phone || order.phoneNumber || "—")}</p>
        <p>${escapeHtml(order.address || "Counter pickup")}</p>
        <p>Delivery Date: ${escapeHtml(formatDate(order.deliveryDate))}</p>
        <hr />
        ${(order.items || []).map((item) => `<p>${escapeHtml(item.name || "Product")} — ${escapeHtml(item.weight || "")} × ${Number(item.quantity || 1)}</p>`).join("")}
        <hr />
        <p><strong>Total: ${escapeHtml(formatPrice(order.total || 0))}</strong> · Payment: ${escapeHtml(formatPaymentLabel(order.paymentStatus))}</p>
      </section>
    `,
    )
    .join("");
  printWindow.document.write(`<html><head><title>Packing Slips</title><style>body{font-family:"DM Sans",Arial,sans-serif;padding:24px;color:#1e293b}section{break-after:page;border:1px solid #cbd5e1;border-radius:10px;padding:20px;margin-bottom:20px}p{margin:7px 0;font-size:13px}hr{border:0;border-top:1px dashed #cbd5e1;margin:12px 0}</style></head><body>${slips}</body></html>`);
  printWindow.document.close();
  printWindow.print();
}

export function parseCsvRows(text) {
  const rows = [];
  let row = [];
  let cell = "";
  let inQuotes = false;

  for (let i = 0; i < text.length; i += 1) {
    const ch = text[i];
    const next = text[i + 1];
    if (inQuotes) {
      if (ch === '"' && next === '"') {
        cell += '"';
        i += 1;
      } else if (ch === '"') {
        inQuotes = false;
      } else {
        cell += ch;
      }
    } else if (ch === '"') {
      inQuotes = true;
    } else if (ch === ",") {
      row.push(cell.trim());
      cell = "";
    } else if (ch === "\n" || ch === "\r") {
      if (ch === "\r" && next === "\n") i += 1;
      row.push(cell.trim());
      if (row.some((value) => value !== "")) rows.push(row);
      row = [];
      cell = "";
    } else {
      cell += ch;
    }
  }
  row.push(cell.trim());
  if (row.some((value) => value !== "")) rows.push(row);
  return rows;
}
