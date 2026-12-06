import { useEffect, useRef, useState } from "react";
import AccountPage from "../layouts/AccountPage.jsx";
import OrderProgress, { getOrderStatusLabel, getOrderTitle } from "../components/OrderProgress.jsx";
import { useAuth } from "../hooks/useAuth.js";
import { subscribeToMyOrders } from "../services/orderService.js";
import { enableOrderNotifications } from "../services/notificationService.js";
import { formatPrice } from "../utils/formatPrice.js";

function formatDate(value) {
  if (!value) return "—";
  const date = new Date(typeof value?.toDate === "function" ? value.toDate() : value);
  return Number.isNaN(date.getTime()) ? "—" : date.toLocaleDateString();
}

export default function MyOrders() {
  const { user } = useAuth();
  const [orders, setOrders] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [notificationsEnabled, setNotificationsEnabled] = useState(
    () => typeof Notification !== "undefined" && Notification.permission === "granted",
  );
  const [notificationLoading, setNotificationLoading] = useState(false);
  const [notificationMessage, setNotificationMessage] = useState("");
  const [notificationError, setNotificationError] = useState("");
  const [statusNotification, setStatusNotification] = useState(null);
  const [statusNotificationLeaving, setStatusNotificationLeaving] = useState(false);
  const previousStatuses = useRef(null);

  useEffect(() => {
    let active = true;
    previousStatuses.current = null;
    if (!user) {
      setOrders([]);
      setLoading(false);
      return () => { active = false; };
    }

    setLoading(true);
    setError("");
    const unsubscribe = subscribeToMyOrders(
      user,
      (result) => {
        if (!active) return;
        if (previousStatuses.current) {
          const changedOrder = result.find((order) => (
            previousStatuses.current.has(order.id)
            && previousStatuses.current.get(order.id) !== order.status
          ));
          if (changedOrder) {
            setStatusNotificationLeaving(false);
            setStatusNotification({
              title: "Order status update",
              message: `${getOrderTitle(changedOrder)} is now ${getOrderStatusLabel(changedOrder.status).toLowerCase()}.`,
              href: `/order-tracking?id=${encodeURIComponent(changedOrder.id)}`,
            });
          }
        }
        previousStatuses.current = new Map(result.map((order) => [order.id, order.status]));
        setOrders(result);
        setLoading(false);
      },
      (loadError) => {
        if (!active) return;
        setError(loadError?.message || "Could not load your orders.");
        setLoading(false);
      },
    );
    return () => {
      active = false;
      unsubscribe();
    };
  }, [user?.uid, user?.phoneNumber]);

  useEffect(() => {
    if (!statusNotification) return undefined;
    setStatusNotificationLeaving(false);
    const timeout = window.setTimeout(() => setStatusNotificationLeaving(true), 6500);
    return () => window.clearTimeout(timeout);
  }, [statusNotification]);

  useEffect(() => {
    if (!statusNotification || !statusNotificationLeaving) return undefined;
    const timeout = window.setTimeout(() => setStatusNotification(null), 240);
    return () => window.clearTimeout(timeout);
  }, [statusNotification, statusNotificationLeaving]);

  async function handleEnableNotifications() {
    setNotificationLoading(true);
    setNotificationError("");
    setNotificationMessage("");
    try {
      await enableOrderNotifications(user);
      setNotificationsEnabled(true);
      setNotificationMessage("Browser notifications are enabled on this device.");
    } catch (enableError) {
      setNotificationError(enableError?.message || "Could not enable browser notifications.");
      setNotificationsEnabled(typeof Notification !== "undefined" && Notification.permission === "granted");
    } finally {
      setNotificationLoading(false);
    }
  }

  return (
    <AccountPage title="My orders" description="Follow your order from confirmation through delivery.">
      {statusNotification && (
        <aside
          aria-live="polite"
          className={`order-status-notification${statusNotificationLeaving ? " is-leaving" : ""}`}
          role="status"
        >
          <div>
            <strong>{statusNotification.title}</strong>
            <span>{statusNotification.message}</span>
          </div>
          <a href={statusNotification.href}>Track your order <span aria-hidden="true">→</span></a>
          <button aria-label="Dismiss order notification" onClick={() => setStatusNotificationLeaving(true)} type="button">×</button>
        </aside>
      )}
      <section className="account-card order-notification-card">
        <div>
          <h2>Order notifications</h2>
          <p>Get a browser alert whenever an order is received, confirmed, prepared, delivered, or its status changes.</p>
        </div>
        <button className="button button-primary" disabled={notificationLoading} onClick={handleEnableNotifications} type="button">
          {notificationLoading
            ? "Enabling alerts…"
            : notificationsEnabled
              ? "Refresh this device"
              : "Enable browser alerts"}
        </button>
        {notificationMessage && <p className="account-inline-status is-success" role="status">{notificationMessage}</p>}
        {notificationError && <p className="account-inline-status is-error" role="alert">{notificationError}</p>}
      </section>
      {error && <p className="account-inline-status is-error" role="alert">{error}</p>}
      {loading ? <section className="account-card"><p>Loading your orders…</p></section> : orders.length ? (
        orders.map((order) => (
          <article className="account-card account-order-card" key={order.id}>
            <header className="account-order-header">
              <div><p className="eyebrow">ORDER #{order.id.slice(-8)}</p><h2>{getOrderTitle(order)}</h2></div>
              <span className="account-order-total">{formatPrice(order.total || 0)}</span>
            </header>
            <p className="account-order-meta">Placed {formatDate(order.createdAt)} · Delivery {formatDate(order.deliveryDate)}</p>
            <OrderProgress status={order.status} />
            <div className="account-order-items">
              {order.items?.map((item, index) => (
                <p key={`${item.id || item.name}-${index}`}>
                  <span>{item.name} · {item.weight || "Weight not recorded"} × {item.quantity || 1}</span>
                  <strong>{formatPrice((item.unitPrice || 0) * (item.quantity || 1))}</strong>
                </p>
              ))}
            </div>
            <p className="account-order-address">Delivery address: {order.address || "—"}</p>
            <div className="account-order-footer">
              <span>Status: {getOrderStatusLabel(order.status)}</span>
              <a href={`/order-tracking?id=${encodeURIComponent(order.id)}`}>Track order</a>
            </div>
          </article>
        ))
      ) : (
        <section className="account-card account-empty-state">
          <h2>No orders yet</h2>
          <p>When you place an order, its confirmation, preparation, and delivery status will appear here.</p>
          <a className="button button-primary" href="/products">Explore fresh cuts</a>
        </section>
      )}
    </AccountPage>
  );
}
