import { formatPrice } from "../utils/formatPrice.js";
import { describeCustomization } from "../utils/productCustomization.js";

export default function CartDrawer({ isOpen, onClose, items, onRemove, isLoading, isReady }) {
  if (!isOpen) return null;
  const total = items.reduce((sum, item) => sum + item.price * item.quantity, 0);

  return (
    <div className="drawer-backdrop" onMouseDown={(event) => event.target === event.currentTarget && onClose()}>
      <aside className="cart-drawer" aria-label="Your shopping cart">
        <div className="drawer-heading">
          <div><p className="eyebrow">YOUR ORDER</p><h2>Your basket</h2></div>
          <button className="plain-button" onClick={onClose} aria-label="Close cart">✕</button>
        </div>
        {!isReady ? (
          <p className="empty-note" role="status">
            {isLoading ? "Syncing your saved basket..." : "Your account basket could not be loaded. Check the message on the page and try again."}
          </p>
        ) : items.length === 0 ? <p className="empty-note">Your basket is waiting for something delicious.</p> : (
          <>
            <div className="drawer-items">
              {items.map(({ id, name, image, price, quantity, weight, customization }) => (
                <div className="drawer-item" key={id}>
                  <img src={image} alt="" />
                  <div className="drawer-item-copy">
                    <strong>{name}</strong>
                    <span>{weight} · Qty {quantity} · {formatPrice(price * quantity)}</span>
                    {customization && <small>{describeCustomization(customization)}</small>}
                  </div>
                  <button className="plain-button" disabled={isLoading} onClick={() => onRemove(id)} aria-label={`Remove ${name}`}>Remove</button>
                </div>
              ))}
            </div>
            <div className="drawer-total"><span>Subtotal</span><strong>{formatPrice(total)}</strong></div>
            <a className="button button-primary drawer-checkout" href="/checkout" onClick={onClose}>Continue to checkout</a>
          </>
        )}
      </aside>
    </div>
  );
}
