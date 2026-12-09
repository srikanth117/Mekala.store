import { useEffect, useMemo, useState } from "react";
import { useAuth } from "../hooks/useAuth.js";
import { useCart } from "../hooks/useCart.js";
import { getSavedAddresses } from "../services/accountService.js";
import {
  createCashOnDeliveryOrder,
  getPersonalDiscounts,
  getRewardProgress,
} from "../services/orderService.js";
import { getStoreCheckoutConfig, validateStoreCoupon } from "../services/storeCheckoutService.js";
import { formatPrice } from "../utils/formatPrice.js";
import "../styles/Checkout.css";

const STORE_WHATSAPP_NUMBER = "917799272575";
const STORE_PICKUP_ADDRESS = "Opposite Yellamma Temple, Indiramma Colony, Siddipet, Telangana";

function getLocalDateString(offsetDays = 0) {
  const date = new Date();
  date.setDate(date.getDate() + offsetDays);
  const parts = new Intl.DateTimeFormat("en-CA", {
    timeZone: "Asia/Kolkata",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).formatToParts(date);
  const values = Object.fromEntries(parts.map(({ type, value }) => [type, value]));
  return `${values.year}-${values.month}-${values.day}`;
}

function getDiscountAmount(discount, subtotal) {
  if (!discount) return 0;
  const value = Number(discount.discountValue ?? discount.percent) || 0;
  const amount = discount.discountType === "fixed" ? value : (subtotal * value) / 100;
  const capped = Number(discount.maximumDiscountAmount) > 0
    ? Math.min(amount, Number(discount.maximumDiscountAmount))
    : amount;
  return Math.min(Math.round(capped * 100) / 100, subtotal);
}

function WhatsAppIcon() {
  return (
    <svg viewBox="0 0 24 24" aria-hidden="true">
      <path d="M20 11.7a8 8 0 0 1-11.8 7L4 20l1.3-4A8 8 0 1 1 20 11.7Z" />
      <path d="M8.5 7.5c.4 3.4 2.6 5.6 6 6l1.2-1.2c.2-.2.5-.3.7-.2l2 .8c-.2 2-1.3 3-3 3-4.7-.2-8.7-4.2-8.9-8.9 0-1.7 1-2.8 3-3l.8 2c.1.3 0 .5-.2.7l-1.6.8Z" />
    </svg>
  );
}

function formatAddress(addr) {
  return [addr.line1, addr.line2, addr.city, addr.state, addr.postalCode].filter(Boolean).join(", ");
}

export default function Checkout() {
  const { user } = useAuth();
  const { items, cartReady, cartLoading, clearCart } = useCart();
  const todayDate = useMemo(() => getLocalDateString(0), []);
  const tomorrowDate = useMemo(() => getLocalDateString(1), []);

  const [customerName, setCustomerName] = useState(user?.displayName || "");
  const [email, setEmail] = useState(user?.email || "");
  const [phone, setPhone] = useState(user?.phoneNumber || "");
  const [address, setAddress] = useState(STORE_PICKUP_ADDRESS);
  const [deliveryDate, setDeliveryDate] = useState(() => getLocalDateString(0));
  const [fulfillment, setFulfillment] = useState("Pickup");
  const [paymentMethod, setPaymentMethod] = useState("cash_on_delivery");
  const [upiTransactionId, setUpiTransactionId] = useState("");
  const [savedAddresses, setSavedAddresses] = useState([]);
  const [rewardProgress, setRewardProgress] = useState(null);
  const [personalDiscounts, setPersonalDiscounts] = useState([]);
  const [personalDiscountId, setPersonalDiscountId] = useState("");
  const [rewardApplied, setRewardApplied] = useState(false);
  const [couponInput, setCouponInput] = useState("");
  const [appliedCoupon, setAppliedCoupon] = useState(null);
  const [couponMessage, setCouponMessage] = useState("");
  const [couponLoading, setCouponLoading] = useState(false);
  const [checkoutSettings, setCheckoutSettings] = useState({
    taxEnabled: false,
    taxLabel: "GST",
    taxRate: 0,
    defaultShippingCharge: 0,
    freeShippingThreshold: 1000,
  });
  const [shippingMethods, setShippingMethods] = useState([]);
  const [shippingMethodRecordKey, setShippingMethodRecordKey] = useState("");
  const [checkoutConfigReady, setCheckoutConfigReady] = useState(false);
  const [checkoutConfigError, setCheckoutConfigError] = useState("");
  const [loadingOffers, setLoadingOffers] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [message, setMessage] = useState("");
  const [whatsappNotice, setWhatsappNotice] = useState("");
  const [order, setOrder] = useState(null);

  const subtotal = useMemo(
    () => Math.round(items.reduce((sum, item) => sum + item.price * item.quantity, 0) * 100) / 100,
    [items],
  );
  const selectedDiscount = personalDiscounts.find(
    (discount) => (discount.discountId || discount.id) === personalDiscountId,
  ) || null;
  const rewardPercent = rewardProgress?.nextDiscountPercent || 0;
  const personalDiscountAmount = getDiscountAmount(selectedDiscount, subtotal);
  const rewardDiscount = rewardApplied
    ? Math.round(subtotal * rewardPercent) / 100
    : 0;
  const currentCoupon = appliedCoupon?.subtotal === subtotal ? appliedCoupon : null;
  const activeDiscountAmount = currentCoupon
    ? currentCoupon.discountAmount
    : personalDiscountId ? personalDiscountAmount : rewardDiscount;
  const discountedSubtotal = Math.max(0, Math.round((subtotal - activeDiscountAmount) * 100) / 100);
  const selectedShippingMethod = shippingMethods.find((method) => method.recordKey === shippingMethodRecordKey) || null;
  const shippingThreshold = selectedShippingMethod
    ? Number(selectedShippingMethod.freeShippingThreshold) || 0
    : Number(checkoutSettings.freeShippingThreshold ?? 1000);
  const deliveryCharge = selectedShippingMethod
    ? Number(selectedShippingMethod.charge) || 0
    : Number(checkoutSettings.defaultShippingCharge) || 0;
  const qualifiesForFreeShipping = shippingThreshold > 0 && discountedSubtotal >= shippingThreshold;
  const shippingCharge = fulfillment === "Delivery"
    && !qualifiesForFreeShipping
    ? deliveryCharge
    : 0;
  const taxAmount = checkoutSettings.taxEnabled
    ? Math.round(discountedSubtotal * (Number(checkoutSettings.taxRate) || 0)) / 100
    : 0;
  const total = Math.round((discountedSubtotal + shippingCharge + taxAmount) * 100) / 100;

  useEffect(() => {
    let active = true;
    getStoreCheckoutConfig()
      .then((config) => {
        if (!active) return;
        setCheckoutSettings((current) => ({ ...current, ...(config?.settings || {}) }));
        const methods = config?.shippingMethods || [];
        setShippingMethods(methods);
        setShippingMethodRecordKey((current) => current || methods[0]?.recordKey || "");
        setCheckoutConfigReady(true);
      })
      .catch((error) => {
        if (!active) return;
        setCheckoutConfigError(error?.message || "Checkout pricing could not be loaded.");
      });
    return () => { active = false; };
  }, []);

  useEffect(() => {
    setCustomerName(user?.displayName || "");
    setEmail(user?.email || "");
    setPhone(user?.phoneNumber || "");
  }, [user?.uid, user?.displayName, user?.email, user?.phoneNumber]);

  useEffect(() => {
    if (!user) {
      setPersonalDiscounts([]);
      setRewardProgress(null);
      setSavedAddresses([]);
      return undefined;
    }
    let active = true;
    setLoadingOffers(true);
    Promise.all([
      getRewardProgress(user),
      getPersonalDiscounts(user),
      getSavedAddresses(user.uid).catch(() => []),
    ])
      .then(([progress, discounts, addresses]) => {
        if (!active) return;
        setRewardProgress(progress);
        setPersonalDiscounts(discounts);
        setSavedAddresses(addresses);
        const requestedDiscount = new URLSearchParams(window.location.search).get("discount");
        const match = discounts.find(
          (discount) => discount.status === "available"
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

  function handleFulfillmentChange(nextFulfillment) {
    setFulfillment(nextFulfillment);
    if (nextFulfillment === "Pickup" && !address.trim()) {
      setAddress(STORE_PICKUP_ADDRESS);
    } else if (nextFulfillment === "Delivery" && address.trim() === STORE_PICKUP_ADDRESS) {
      const firstSaved = savedAddresses[0];
      setAddress(firstSaved ? formatAddress(firstSaved) : "");
    }
  }

  async function handleApplyCoupon() {
    setCouponMessage("");
    if (!user) {
      setCouponMessage("Sign in to apply a coupon.");
      return;
    }
    if (!couponInput.trim()) {
      setCouponMessage("Enter a coupon code.");
      return;
    }
    setCouponLoading(true);
    try {
      const coupon = await validateStoreCoupon(couponInput, subtotal);
      setAppliedCoupon({ ...coupon, subtotal });
      setPersonalDiscountId("");
      setRewardApplied(false);
      setCouponMessage(`${coupon.code} applied — ${formatPrice(coupon.discountAmount)} off.`);
    } catch (error) {
      setAppliedCoupon(null);
      setCouponMessage(error?.message || "This coupon could not be applied.");
    } finally {
      setCouponLoading(false);
    }
  }

  function buildWhatsAppOrderUrl({ orderId = "", customItems = items, customTotal = total, customSubtotal = subtotal, customDiscount = activeDiscountAmount } = {}) {
    const lines = [
      orderId ? `*Mekala.Store Order #${String(orderId).slice(-8)}*` : "*New Order — Mekala.Store*",
      "",
      `Customer: ${customerName.trim() || "Guest customer"}`,
      phone.trim() ? `Phone: ${phone.trim()}` : "",
      email.trim() ? `Email: ${email.trim()}` : "",
      `Fulfillment: ${fulfillment}`,
      `Date: ${deliveryDate || todayDate}`,
      `Address: ${address.trim() || (fulfillment === "Pickup" ? STORE_PICKUP_ADDRESS : "Not provided")}`,
      `Payment: ${paymentMethod === "upi" ? `UPI (${upiTransactionId.trim() || "Pending ref"})` : "Cash on delivery"}`,
      "",
      "*Items:*",
      ...customItems.map((item) => `• ${item.name} (${item.weight || "pack"}) × ${item.quantity} = ${formatPrice(item.price * item.quantity)}`),
      "",
      `Subtotal: ${formatPrice(customSubtotal)}`,
      customDiscount > 0 ? `Discount: −${formatPrice(customDiscount)}` : "",
      shippingCharge > 0 ? `Delivery: ${formatPrice(shippingCharge)}` : "",
      taxAmount > 0 ? `${checkoutSettings.taxLabel || "Tax"}: ${formatPrice(taxAmount)}` : "",
      `*Total: ${formatPrice(customTotal)}*`,
    ].filter(Boolean);

    return `https://wa.me/${STORE_WHATSAPP_NUMBER}?text=${encodeURIComponent(lines.join("\n"))}`;
  }

  function handleOrderOnWhatsApp() {
    setMessage("");
    setWhatsappNotice("");
    if (!items.length) {
      setMessage("Add cuts to your basket before ordering on WhatsApp.");
      return;
    }
    if (user && !customerName.trim()) {
      setMessage("Enter your name before ordering on WhatsApp.");
      return;
    }
    if (user && !phone.trim()) {
      setMessage("Enter your phone number so our counter can confirm your order.");
      return;
    }
    if (fulfillment === "Delivery" && address.trim().length < 5) {
      setMessage("Enter your delivery address before ordering on WhatsApp.");
      return;
    }

    const url = buildWhatsAppOrderUrl();
    window.open(url, "_blank", "noopener,noreferrer");
    setWhatsappNotice("Opened WhatsApp with your complete order summary. Send the message to confirm with our counter.");
  }

  async function submitOrder(event) {
    event.preventDefault();
    setMessage("");
    setWhatsappNotice("");
    if (!user) {
      setMessage("Sign in to place an online order, or use Order on WhatsApp below.");
      return;
    }
    if (!cartReady || !items.length) {
      setMessage("Your basket is empty or still syncing.");
      return;
    }
    if (!checkoutConfigReady) {
      setMessage(checkoutConfigError || "Checkout pricing is still loading. Please try again.");
      return;
    }
    setSubmitting(true);
    try {
      const placedOrder = await createCashOnDeliveryOrder({
        user,
        customerName,
        email,
        phone,
        address: address.trim() || STORE_PICKUP_ADDRESS,
        deliveryDate,
        items,
        rewardApplied,
        rewardPercent,
        personalDiscountApplied: Boolean(personalDiscountId),
        personalDiscountId,
        fulfillment,
        paymentMethod,
        upiTransactionId,
        couponCode: currentCoupon?.code || "",
        shippingMethodRecordKey: fulfillment === "Delivery" ? shippingMethodRecordKey : "",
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
          <p>Order <strong>#{String(order.id).slice(-8)}</strong> has been received for <strong>{order.deliveryDate || deliveryDate}</strong> ({order.fulfillment || fulfillment}).</p>
          <p>Status: <strong>{(order.status || "Pending confirmation").replace(/_/g, " ")}</strong></p>
          <div className="checkout-confirmation-actions">
            <a className="button button-primary" href={`/order-tracking?id=${encodeURIComponent(order.id)}`}>Track order</a>
            <a
              className="checkout-whatsapp-button"
              href={buildWhatsAppOrderUrl({
                orderId: order.id,
                customItems: order.items || items,
                customTotal: order.total ?? total,
                customSubtotal: order.subtotal ?? subtotal,
                customDiscount: order.discountAmount ?? activeDiscountAmount,
              })}
              rel="noreferrer"
              target="_blank"
            >
              <WhatsAppIcon />
              <span>Send copy on WhatsApp</span>
            </a>
            <a className="button button-light" href="/my-orders">My orders</a>
          </div>
        </div>
      </section>
    );
  }

  return (
    <section className="content-page checkout-page">
      <nav aria-label="Breadcrumb" className="breadcrumbs">
        <a href="/">Home</a>
        <span aria-hidden="true">/</span>
        <a href="/cart">Basket</a>
        <span aria-hidden="true">/</span>
        <span aria-current="page">Checkout</span>
      </nav>

      <header className="checkout-heading">
        <div>
          <p className="eyebrow">ALMOST THERE</p>
          <h1>Checkout</h1>
          <p>Schedule pickup or delivery for any day, or send your order straight to WhatsApp.</p>
        </div>
        <div className="checkout-progress" aria-label="Checkout steps">
          <span><strong>1</strong> Contact &amp; Date</span>
          <span><strong>2</strong> Fulfillment</span>
          <span><strong>3</strong> Payment</span>
        </div>
      </header>

      {!user ? (
        <div className="empty-panel checkout-signin">
          <h2>Sign in for online tracking &amp; rewards</h2>
          <p>
            Sign in to save your order in your account and apply loyalty rewards, or send your basket directly on WhatsApp.
          </p>
          <div className="checkout-signin-actions">
            <a className="button button-primary" href="/login">Sign in to checkout</a>
            {items.length > 0 && (
              <button className="checkout-whatsapp-button" onClick={handleOrderOnWhatsApp} type="button">
                <WhatsAppIcon />
                <span>Order on WhatsApp ({formatPrice(subtotal)})</span>
              </button>
            )}
          </div>
          {whatsappNotice && <p className="checkout-success-note" role="status">{whatsappNotice}</p>}
        </div>
      ) : !cartReady ? (
        <div className="empty-panel">{cartLoading ? "Syncing your basket..." : "Your basket could not be loaded."}</div>
      ) : !items.length ? (
        <div className="empty-panel"><p>Your basket is empty.</p><a className="button button-primary" href="/products">Browse products</a></div>
      ) : (
        <div className="checkout-layout">
          <form className="checkout-form" id="checkout-form" onSubmit={submitOrder}>
            <section className="checkout-card">
              <div className="checkout-step-heading"><span>01</span><div><h2>Contact &amp; schedule</h2><p>Pick today or any upcoming date.</p></div></div>
              <div className="checkout-form-grid">
                <label>Full name<input autoComplete="name" maxLength="80" required value={customerName} onChange={(event) => setCustomerName(event.target.value)} /></label>
                <label>Email address<input autoComplete="email" type="email" maxLength="254" required value={email} onChange={(event) => setEmail(event.target.value)} /></label>
                <label>Phone number<input autoComplete="tel" maxLength="24" placeholder="+91 98765 43210" required value={phone} onChange={(event) => setPhone(event.target.value)} /></label>
                <div className="checkout-date-field">
                  <label>
                    Delivery / Pickup date
                    <input
                      type="date"
                      min={todayDate}
                      required
                      value={deliveryDate}
                      onChange={(event) => setDeliveryDate(event.target.value)}
                    />
                  </label>
                  <div className="checkout-date-chips">
                    <button
                      className={deliveryDate === todayDate ? "checkout-chip is-active" : "checkout-chip"}
                      onClick={() => setDeliveryDate(todayDate)}
                      type="button"
                    >
                      Today
                    </button>
                    <button
                      className={deliveryDate === tomorrowDate ? "checkout-chip is-active" : "checkout-chip"}
                      onClick={() => setDeliveryDate(tomorrowDate)}
                      type="button"
                    >
                      Tomorrow
                    </button>
                  </div>
                </div>
              </div>

              {savedAddresses.length > 0 && (
                <div className="checkout-saved-addresses">
                  <span>Saved addresses</span>
                  <div className="checkout-address-chips">
                    {savedAddresses.map((saved) => {
                      const formatted = formatAddress(saved);
                      return (
                        <button
                          className={address === formatted ? "checkout-chip is-active" : "checkout-chip"}
                          key={saved.id}
                          onClick={() => { setAddress(formatted); setFulfillment("Delivery"); }}
                          type="button"
                        >
                          {saved.label || saved.recipient || "Address"} · {saved.city}
                        </button>
                      );
                    })}
                  </div>
                </div>
              )}

              <label>
                {fulfillment === "Pickup" ? "Pickup / Contact address" : "Delivery address"}
                <textarea
                  autoComplete="street-address"
                  minLength="5"
                  maxLength="500"
                  placeholder="House no., street, landmark, Siddipet..."
                  required
                  rows="3"
                  value={address}
                  onChange={(event) => setAddress(event.target.value)}
                />
              </label>
            </section>

            <section className="checkout-card">
              <div className="checkout-step-heading"><span>02</span><div><h2>Fulfillment</h2><p>Choose store counter pickup or local delivery.</p></div></div>
              <fieldset className="checkout-options">
                <label className={fulfillment === "Pickup" ? "is-selected" : ""}>
                  <input type="radio" name="fulfillment" checked={fulfillment === "Pickup"} onChange={() => handleFulfillmentChange("Pickup")} />
                  <span><strong>Store Pickup</strong><small>Indiramma Colony counter, Siddipet</small></span>
                </label>
                <label className={fulfillment === "Delivery" ? "is-selected" : ""}>
                  <input type="radio" name="fulfillment" checked={fulfillment === "Delivery"} onChange={() => handleFulfillmentChange("Delivery")} />
                  <span><strong>Home Delivery</strong><small>Freshly packed daily, 6:00 AM–8:00 PM</small></span>
                </label>
              </fieldset>
              {fulfillment === "Delivery" && shippingMethods.length > 0 && (
                <label className="checkout-shipping-method">
                  Delivery method
                  <select value={shippingMethodRecordKey} onChange={(event) => setShippingMethodRecordKey(event.target.value)}>
                    {shippingMethods.map((method) => (
                      <option key={method.recordKey} value={method.recordKey}>
                        {method.name} · {formatPrice(method.charge)}{method.deliveryEstimate ? ` · ${method.deliveryEstimate}` : ""}
                      </option>
                    ))}
                  </select>
                </label>
              )}
            </section>

            <section className="checkout-card">
              <div className="checkout-step-heading"><span>03</span><div><h2>Payment</h2><p>Pay on delivery/pickup or enter your UPI reference.</p></div></div>
              <fieldset className="checkout-options">
                <label className={paymentMethod === "cash_on_delivery" ? "is-selected" : ""}>
                  <input type="radio" name="payment" checked={paymentMethod === "cash_on_delivery"} onChange={() => setPaymentMethod("cash_on_delivery")} />
                  <span><strong>Cash on delivery</strong><small>Pay cash or UPI when you receive cuts</small></span>
                </label>
                <label className={paymentMethod === "upi" ? "is-selected" : ""}>
                  <input type="radio" name="payment" checked={paymentMethod === "upi"} onChange={() => setPaymentMethod("upi")} />
                  <span><strong>UPI reference</strong><small>Enter UTR / transaction reference ID</small></span>
                </label>
              </fieldset>
              {paymentMethod === "upi" && (
                <label>
                  Transaction reference
                  <input minLength="6" maxLength="80" placeholder="Enter 12-digit UTR or UPI ref" required value={upiTransactionId} onChange={(event) => setUpiTransactionId(event.target.value)} />
                </label>
              )}
            </section>

            {message && <p className="checkout-error" role="alert">{message}</p>}
            {whatsappNotice && <p className="checkout-success-note" role="status">{whatsappNotice}</p>}
          </form>

          <aside className="checkout-summary" aria-label="Order summary">
            <div className="checkout-step-heading"><span>04</span><div><h2>Order summary</h2><p>{items.length} {items.length === 1 ? "item" : "items"}</p></div></div>
            <div className="checkout-items">
              {items.map((item) => (
                <article className="checkout-item" key={item.id}>
                  <img src={item.image} alt={item.name} />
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
                    <label className={personalDiscountId === id ? "checkout-offer is-selected" : "checkout-offer"} key={id}>
                      <input type="radio" name="discount" checked={personalDiscountId === id} onChange={() => { setPersonalDiscountId(id); setRewardApplied(false); setAppliedCoupon(null); }} />
                      <span><strong>{discount.title || "Personal offer"}</strong><small>{value}</small></span>
                    </label>
                  );
                })}
                {personalDiscountId && <button className="plain-button" type="button" onClick={() => setPersonalDiscountId("")}>Remove offer</button>}
              </section>
            )}

            {!personalDiscountId && rewardPercent > 0 && (
              <label className={rewardApplied ? "checkout-offer is-selected" : "checkout-offer"}>
                <input type="checkbox" checked={rewardApplied} onChange={(event) => { setRewardApplied(event.target.checked); if (event.target.checked) setAppliedCoupon(null); }} />
                <span><strong>Account reward</strong><small>{rewardPercent}% off</small></span>
              </label>
            )}

            <section className="checkout-offers">
              <h3>Coupon code</h3>
              <div className="checkout-coupon-row">
                <input
                  aria-label="Coupon code"
                  autoCapitalize="characters"
                  maxLength="32"
                  placeholder="Enter code"
                  value={couponInput}
                  onChange={(event) => setCouponInput(event.target.value.toUpperCase())}
                />
                <button className="button button-secondary" disabled={couponLoading || !couponInput.trim()} onClick={handleApplyCoupon} type="button">
                  {couponLoading ? "Checking..." : currentCoupon ? "Applied" : "Apply"}
                </button>
              </div>
              {couponMessage && <p className={currentCoupon ? "checkout-success-note" : "checkout-error"} role="status">{couponMessage}</p>}
              {appliedCoupon && !currentCoupon && <p className="checkout-error" role="status">Basket changed. Apply the coupon again.</p>}
              {currentCoupon && <button className="plain-button" type="button" onClick={() => { setAppliedCoupon(null); setCouponMessage(""); }}>Remove coupon</button>}
            </section>

            {loadingOffers && <p className="muted-copy small-copy">Loading rewards and offers...</p>}
            {checkoutConfigError && <p className="checkout-error" role="alert">Checkout pricing could not load: {checkoutConfigError}</p>}

            <div className="checkout-totals">
              <p><span>Subtotal</span><strong>{formatPrice(subtotal)}</strong></p>
              {personalDiscountId && <p className="checkout-discount"><span>Personal offer</span><strong>−{formatPrice(personalDiscountAmount)}</strong></p>}
              {rewardApplied && <p className="checkout-discount"><span>Account reward</span><strong>−{formatPrice(rewardDiscount)}</strong></p>}
              {currentCoupon && <p className="checkout-discount"><span>Coupon {currentCoupon.code}</span><strong>−{formatPrice(currentCoupon.discountAmount)}</strong></p>}
              {shippingCharge > 0 && <p><span>Delivery</span><strong>{formatPrice(shippingCharge)}</strong></p>}
              {taxAmount > 0 && <p><span>{checkoutSettings.taxLabel || "Tax"}</span><strong>{formatPrice(taxAmount)}</strong></p>}
              <p className="checkout-grand-total"><span>Total</span><strong>{formatPrice(total)}</strong></p>
            </div>

            <div className="checkout-actions-stack">
              <button className="button button-primary checkout-submit" disabled={submitting || !checkoutConfigReady} form="checkout-form" type="submit">
                {submitting ? "Placing order..." : `Place order · ${formatPrice(total)}`}
              </button>
              <button className="checkout-whatsapp-button" onClick={handleOrderOnWhatsApp} type="button">
                <WhatsAppIcon />
                <span>Order on WhatsApp</span>
              </button>
              <p className="checkout-safety-note">
                Online orders are saved securely to your account for live tracking, or tap WhatsApp to order directly with our counter.
              </p>
            </div>
          </aside>
        </div>
      )}
    </section>
  );
}
