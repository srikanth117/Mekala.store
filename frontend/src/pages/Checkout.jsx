import { useEffect, useMemo, useState } from "react";
import { useAuth } from "../hooks/useAuth.js";
import { useCart } from "../hooks/useCart.js";
import {
  createCashOnDeliveryOrder,
  getPersonalDiscounts,
  getRewardProgress,
} from "../services/orderService.js";
import { formatPrice } from "../utils/formatPrice.js";
import "../styles/Checkout.css";

function getUpcomingSundays(count = 8) {
  const dates = [];
  const date = new Date();
  while (dates.length < count) {
    date.setDate(date.getDate() + 1);
    if (date.getDay() === 0) dates.push([
      date.getFullYear(),
      String(date.getMonth() + 1).padStart(2, "0"),
      String(date.getDate()).padStart(2, "0"),
    ].join("-"));
  }
  return dates;
}

function getDiscountAmount(discount, subtotal) {
  if (!discount) return 0;
  const value = Number(discount.discountValue ?? discount.percent) || 0;
  const amount = discount.discountType === "fixed" ? value : subtotal * value / 100;
  const capped = Number(discount.maximumDiscountAmount) > 0
    ? Math.min(amount, Number(discount.maximumDiscountAmount))
    : amount;
  return Math.min(Math.round(capped * 100) / 100, subtotal);
}

export default function Checkout() {
  const { user } = useAuth();
  const { items, cartReady, cartLoading, clearCart } = useCart();
  const [customerName, setCustomerName] = useState(user?.displayName || "");
  const [email, setEmail] = useState(user?.email || "");
  const [phone, setPhone] = useState(user?.phoneNumber || "");
  const [address, setAddress] = useState("");
  const [deliveryDate, setDeliveryDate] = useState(() => getUpcomingSundays(1)[0] || "");
  const [fulfillment, setFulfillment] = useState("Pickup");
  const [paymentMethod, setPaymentMethod] = useState("cash_on_delivery");
  const [upiTransactionId, setUpiTransactionId] = useState("");
  const [rewardProgress, setRewardProgress] = useState(null);
  const [personalDiscounts, setPersonalDiscounts] = useState([]);
  const [personalDiscountId, setPersonalDiscountId] = useState("");
  const [rewardApplied, setRewardApplied] = useState(false);
  const [loadingOffers, setLoadingOffers] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [message, setMessage] = useState("");
  const [order, setOrder] = useState(null);

  const subtotal = useMemo(
    () => Math.round(items.reduce((sum, item) => sum + item.price * item.quantity, 0) * 100) / 100,
    [items],
  );
  const selectedDiscount = personalDiscounts.find((discount) =>
    (discount.discountId || discount.id) === personalDiscountId,
  ) || null;
  const rewardPercent = rewardProgress?.nextDiscountPercent || 0;
  const personalDiscountAmount = getDiscountAmount(selectedDiscount, subtotal);
  const rewardDiscount = rewardApplied
    ? Math.round(subtotal * rewardPercent) / 100
    : 0;
  const total = Math.round((subtotal - (personalDiscountId ? personalDiscountAmount : rewardDiscount)) * 100) / 100;

  useEffect(() => {
    setCustomerName(user?.displayName || "");
    setEmail(user?.email || "");
    setPhone(user?.phoneNumber || "");
  }, [user?.uid, user?.displayName, user?.email, user?.phoneNumber]);

  useEffect(() => {
    if (!user) {
      setPersonalDiscounts([]);
      setRewardProgress(null);
      return undefined;
    }
    let active = true;
    setLoadingOffers(true);
    Promise.all([getRewardProgress(user), getPersonalDiscounts(user)])
      .then(([progress, discounts]) => {
        if (!active) return;
        setRewardProgress(progress);
        setPersonalDiscounts(discounts);
        const requestedDiscount = new URLSearchParams(window.location.search).get("discount");
        const match = discounts.find((discount) =>
          discount.status === "available"
          && (discount.discountId === requestedDiscount || discount.id === requestedDiscount),
        );
        if (match) setPersonalDiscountId(match.discountId || match.id);
      })
      .catch((error) => {
        if (active) setMessage(error?.message || "Could not load account rewards and offers.");
      })
      .finally(() => {
        if (active) setLoadingOffers(false);
      });
    return () => { active = false; };
  }, [user?.uid]);

  async function submitOrder(event) {
    event.preventDefault();
    setMessage("");
    if (!user) {
      setMessage("Sign in to place an order.");
      return;
    }
    if (!cartReady || !items.length) {
      setMessage("Your basket is empty or still syncing.");
      return;
    }
    setSubmitting(true);
    try {
      const placedOrder = await createCashOnDeliveryOrder({
        user,
        customerName,
        email,
        phone,
        address,
        deliveryDate,
        items,
        rewardApplied,
        rewardPercent,
        personalDiscountApplied: Boolean(personalDiscountId),
        personalDiscountId,
        fulfillment,
        paymentMethod,
        upiTransactionId,
      });
      await clearCart();
      setOrder(placedOrder);
    } catch (error) {
      const code = String(error?.code || "");
      if (code === "unauthenticated") setMessage("Sign in again to place your order.");
      else if (code === "not-found") setMessage("The Appwrite store-api function is not deployed yet.");
      else if (code === "permission-denied") setMessage("Appwrite denied the request. Check collection permissions and try again.");
      else if (code === "internal") setMessage("The order service returned an internal error. Check Appwrite Function logs before retrying.");
      else if (code === "unavailable") setMessage("Appwrite Functions is unavailable. Check your Appwrite endpoint and function deployment.");
      else if (code === "failed-precondition") setMessage(error?.message || "An offer or reward changed. Review checkout and try again.");
      else setMessage(error?.message || "Could not place your order.");
    } finally {
      setSubmitting(false);
    }
  }

  if (order) {
    return (
      <section className="content-page checkout-page">
        <div className="checkout-confirmation" role="status">
          <p className="eyebrow">ORDER RECEIVED</p>
          <h1>Thank you, {order.customerName || customerName}.</h1>
          <p>Order <strong>#{String(order.id).slice(-8)}</strong> has been received.</p>
          <p>Status: <strong>{order.status || "Pending confirmation"}</strong></p>
          <div className="checkout-confirmation-actions">
            <a className="button button-primary" href={`/order-tracking?id=${encodeURIComponent(order.id)}`}>Track order</a>
            <a className="button button-light" href="/my-orders">My orders</a>
          </div>
        </div>
      </section>
    );
  }

  return (
    <section className="content-page checkout-page">
      <header className="checkout-heading">
        <p className="eyebrow">ALMOST THERE</p>
        <h1>Checkout</h1>
        <p>Enter your details to review and submit your order.</p>
      </header>
      {!user ? (
        <div className="empty-panel checkout-signin">
          <h2>Sign in to checkout</h2>
          <p>Orders are associated securely with your account.</p>
          <a className="button button-primary" href="/login">Sign in</a>
        </div>
      ) : !cartReady ? (
        <div className="empty-panel">{cartLoading ? "Syncing your basket..." : "Your basket could not be loaded."}</div>
      ) : !items.length ? (
        <div className="empty-panel"><p>Your basket is empty.</p><a className="button button-primary" href="/products">Browse products</a></div>
      ) : (
        <div className="checkout-layout">
          <form className="checkout-form" onSubmit={submitOrder}>
            <section className="checkout-card">
              <div className="checkout-step-heading"><span>01</span><div><h2>Customer details</h2><p>Where should we contact you?</p></div></div>
              <div className="checkout-form-grid">
                <label>Name<input autoComplete="name" maxLength="80" required value={customerName} onChange={(event) => setCustomerName(event.target.value)} /></label>
                <label>Email<input autoComplete="email" type="email" maxLength="254" required value={email} onChange={(event) => setEmail(event.target.value)} /></label>
                <label>Phone<input autoComplete="tel" maxLength="24" required value={phone} onChange={(event) => setPhone(event.target.value)} /></label>
                <label>Delivery Sunday
                  <select required value={deliveryDate} onChange={(event) => setDeliveryDate(event.target.value)}>
                    {getUpcomingSundays().map((date) => <option key={date} value={date}>{date}</option>)}
                  </select>
                </label>
              </div>
              <label>Address<textarea autoComplete="street-address" minLength="5" maxLength="500" required rows="3" value={address} onChange={(event) => setAddress(event.target.value)} /></label>
            </section>

            <section className="checkout-card">
              <div className="checkout-step-heading"><span>02</span><div><h2>Fulfillment</h2><p>Choose pickup or delivery.</p></div></div>
              <fieldset className="checkout-options">
                <label><input type="radio" name="fulfillment" checked={fulfillment === "Pickup"} onChange={() => setFulfillment("Pickup")} /><span><strong>Pickup</strong></span></label>
                <label><input type="radio" name="fulfillment" checked={fulfillment === "Delivery"} onChange={() => setFulfillment("Delivery")} /><span><strong>Sunday delivery</strong><small>Available 6:00 AM–12:00 PM</small></span></label>
              </fieldset>
            </section>

            <section className="checkout-card">
              <div className="checkout-step-heading"><span>03</span><div><h2>Payment</h2><p>UPI references require store verification.</p></div></div>
              <fieldset className="checkout-options">
                <label><input type="radio" name="payment" checked={paymentMethod === "cash_on_delivery"} onChange={() => setPaymentMethod("cash_on_delivery")} /><span><strong>Cash on delivery</strong></span></label>
                <label><input type="radio" name="payment" checked={paymentMethod === "upi"} onChange={() => setPaymentMethod("upi")} /><span><strong>UPI reference</strong></span></label>
              </fieldset>
              {paymentMethod === "upi" && <label>Transaction reference<input minLength="6" maxLength="80" required value={upiTransactionId} onChange={(event) => setUpiTransactionId(event.target.value)} /></label>}
            </section>

            {message && <p className="checkout-error" role="alert">{message}</p>}
            <button className="button button-primary checkout-submit" disabled={submitting} type="submit">{submitting ? "Placing order..." : "Place order"}</button>
            <p className="checkout-safety-note">Orders are created by the secured Appwrite Function; no order is written directly from this page.</p>
          </form>

          <aside className="checkout-summary" aria-label="Order summary">
            <div className="checkout-step-heading"><span>04</span><div><h2>Your basket</h2><p>{items.length} {items.length === 1 ? "item" : "items"}</p></div></div>
            <div className="checkout-items">
              {items.map((item) => (
                <article className="checkout-item" key={item.id}>
                  <img src={item.image} alt="" />
                  <div><strong>{item.name}</strong><span>{item.weight} · Qty {item.quantity}</span></div>
                  <strong>{formatPrice(item.price * item.quantity)}</strong>
                </article>
              ))}
            </div>
            {personalDiscounts.some((discount) => discount.status === "available") && (
              <section className="checkout-offers">
                <h3>Personal offers</h3>
                {personalDiscounts.filter((discount) => discount.status === "available").map((discount) => {
                  const id = discount.discountId || discount.id;
                  const value = discount.discountType === "fixed"
                    ? `${formatPrice(discount.discountValue)} off`
                    : `${discount.discountValue}% off`;
                  return (
                    <label className="checkout-offer" key={id}>
                      <input type="radio" name="discount" checked={personalDiscountId === id} onChange={() => { setPersonalDiscountId(id); setRewardApplied(false); }} />
                      <span><strong>{discount.title || "Personal offer"}</strong><small>{value}</small></span>
                    </label>
                  );
                })}
                {personalDiscountId && <button className="plain-button" type="button" onClick={() => setPersonalDiscountId("")}>Remove offer</button>}
              </section>
            )}
            {!personalDiscountId && rewardPercent > 0 && (
              <label className="checkout-offer">
                <input type="checkbox" checked={rewardApplied} onChange={(event) => setRewardApplied(event.target.checked)} />
                <span><strong>Account reward</strong><small>{rewardPercent}% off</small></span>
              </label>
            )}
            {loadingOffers && <p className="muted-copy small-copy">Loading rewards and offers...</p>}
            <div className="checkout-totals">
              <p><span>Subtotal</span><strong>{formatPrice(subtotal)}</strong></p>
              {personalDiscountId && <p className="checkout-discount"><span>Personal offer</span><strong>−{formatPrice(personalDiscountAmount)}</strong></p>}
              {rewardApplied && <p className="checkout-discount"><span>Account reward</span><strong>−{formatPrice(rewardDiscount)}</strong></p>}
              <p className="checkout-grand-total"><span>Total</span><strong>{formatPrice(total)}</strong></p>
            </div>
          </aside>
        </div>
      )}
    </section>
  );
}
