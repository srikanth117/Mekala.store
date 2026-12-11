import { useEffect, useState } from "react";
import CartDrawer from "../components/CartDrawer.jsx";
import Footer from "../components/Footer.jsx";
import Navbar from "../components/Navbar.jsx";
import { useCart } from "../hooks/useCart.js";
import { useAuth } from "../hooks/useAuth.js";
import { listenForOrderNotifications } from "../services/notificationService.js";
import { formatPrice } from "../utils/formatPrice.js";

export default function MainLayout({ children }) {
  const [cartOpen, setCartOpen] = useState(false);
  const [notificationError, setNotificationError] = useState("");
  const { user } = useAuth();
  const { items, removeFromCart, cartError, cartLoading, cartReady, cartNotice, clearCartNotice } = useCart();
  const cartCount = items.reduce((sum, item) => sum + item.quantity, 0);
  const cartTotal = items.reduce((sum, item) => sum + item.price * item.quantity, 0);

  useEffect(() => {
    if (!user) return undefined;
    let active = true;
    let generation = 0;
    let unsubscribe = () => {};
    const startListening = async () => {
      const currentGeneration = ++generation;
      unsubscribe();
      setNotificationError("");
      try {
        const stopListening = await listenForOrderNotifications();
        if (active && currentGeneration === generation) unsubscribe = stopListening;
        else stopListening();
      } catch (error) {
        if (active && currentGeneration === generation) {
          setNotificationError(error?.message || "Could not start browser notifications.");
        }
      }
    };
    const handleNotificationsEnabled = () => { void startListening(); };

    window.addEventListener("mekala-order-notifications-enabled", handleNotificationsEnabled);
    if (typeof Notification !== "undefined" && Notification.permission === "granted") {
      void startListening();
    }

    return () => {
      active = false;
      generation += 1;
      window.removeEventListener("mekala-order-notifications-enabled", handleNotificationsEnabled);
      unsubscribe();
    };
  }, [user?.uid, user?.phoneNumber]);

  useEffect(() => {
    if (!cartNotice) return undefined;
    const timeout = window.setTimeout(() => clearCartNotice(cartNotice.id), 3200);
    return () => window.clearTimeout(timeout);
  }, [cartNotice, clearCartNotice]);

  return (
    <>
      <Navbar onOpenCart={() => setCartOpen(true)} cartCount={cartCount} cartTotal={cartTotal} />
      <div className="site-frame">
        <main id="main-content" tabIndex="-1">
          {cartLoading && <p className="cart-sync-status" role="status">Syncing your basket with your account…</p>}
          {cartError && <p className="cart-sync-error" role="alert">{cartError}</p>}
          {notificationError && <p className="cart-sync-error" role="alert">{notificationError}</p>}
          {children}
        </main>
        {cartNotice && (
          <div className="cart-add-notice" key={cartNotice.id} role="status" aria-live="polite">
            <span className="cart-add-notice-icon" aria-hidden="true">
              <svg viewBox="0 0 24 24"><path d="M5 8h14l-1 12H6L5 8Z" /><path d="M9 9V6a3 3 0 0 1 6 0v3" /></svg>
            </span>
            <span className="cart-add-notice-copy">
              <strong>Added to cart</strong>
              <span>{cartCount} {cartCount === 1 ? "item" : "items"} · {formatPrice(cartTotal)}</span>
            </span>
            <button type="button" onClick={() => setCartOpen(true)}>View cart</button>
          </div>
        )}
        <Footer />
      </div>
      <CartDrawer
        isOpen={cartOpen}
        isLoading={cartLoading}
        isReady={cartReady}
        onClose={() => setCartOpen(false)}
        items={items}
        onRemove={removeFromCart}
      />
    </>
  );
}
