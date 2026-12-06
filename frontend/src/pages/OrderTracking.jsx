import { useState } from "react";
import OrderProgress, { getOrderStatusLabel, getOrderTitle } from "../components/OrderProgress.jsx";
import { getOrder } from "../services/orderService.js";
import { formatPrice } from "../utils/formatPrice.js";

function formatDate(value) {
  if (!value) return "—";
  const date = new Date(typeof value?.toDate === "function" ? value.toDate() : value);
  return Number.isNaN(date.getTime()) ? "—" : date.toLocaleDateString();
}

export default function OrderTracking() {
  const [orderId, setOrderId] = useState(() => new URLSearchParams(window.location.search).get("id") || "");
  const [order, setOrder] = useState(null);
  const [message, setMessage] = useState("");
  const [loading, setLoading] = useState(false);

  async function submitTracking(event) {
    event.preventDefault();
    setMessage("");
    setOrder(null);
    setLoading(true);
    try {
      setOrder(await getOrder(orderId.trim()));
    } catch (error) {
      setMessage(error?.message || "Could not load this order.");
    } finally {
      setLoading(false);
    }
  }

  return (
    <section className="content-page narrow-page"><p className="eyebrow">FRESHNESS, ALL THE WAY</p><h1>Track your delivery</h1>
      <form className="form-card" onSubmit={submitTracking}>
        <label>Order reference<input name="order" value={orderId} onChange={(event) => setOrderId(event.target.value)} placeholder="Enter your order reference" required /></label>
        <button className="button button-primary" disabled={loading} type="submit">{loading ? "Checking order…" : "Track order"}</button>
        {message && <p className="form-error" role="alert">{message}</p>}
        <p className="muted-copy small-copy">Sign in with the account or verified phone used for your order.</p>
      </form>
      {order && (
        <article className="account-card account-order-card">
          <header className="account-order-header">
            <div><p className="eyebrow">ORDER #{order.id.slice(-8)}</p><h2>{getOrderTitle(order)}</h2></div>
            <span className="account-order-total">{formatPrice(order.total || 0)}</span>
          </header>
          <p className="account-order-meta">Placed {formatDate(order.createdAt)} · Delivery {formatDate(order.deliveryDate)}</p>
          <OrderProgress status={order.status} />
          <p className="account-order-footer">Status: {getOrderStatusLabel(order.status)}</p>
        </article>
      )}
    </section>
  );
}
