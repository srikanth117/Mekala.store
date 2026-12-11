import { formatPrice } from "../utils/formatPrice.js";
import { describeCustomization } from "../utils/productCustomization.js";
import { useCart } from "../hooks/useCart.js";

export default function Cart() {
  const { items, removeFromCart, setQuantity, cartLoading, cartReady } = useCart();
  const total = items.reduce((sum, item) => sum + item.price * item.quantity, 0);
  return (
    <section className="content-page narrow-page">
      <p className="eyebrow">YOUR ORDER</p><h1>Shopping basket</h1>
      {!cartReady ? <div className="empty-panel"><p>{cartLoading ? "Syncing your saved basket..." : "Your account basket could not be loaded. Check the message above and try again."}</p></div> : items.length === 0 ? <div className="empty-panel"><p>Your basket is empty.</p><a className="button button-primary" href="/products">Explore fresh cuts</a></div> : (
        <>
          <div className="cart-list">{items.map((item) => (
            <article className="cart-row" key={item.id}>
              <img src={item.image} alt="" /><div className="cart-row-info"><strong>{item.name}</strong><span>{item.weight} · {formatPrice(item.price)} each</span>{item.customization && <small>{describeCustomization(item.customization)}</small>}</div>
              <label className="quantity-label">Qty <input disabled={cartLoading} type="number" min="1" value={item.quantity} onChange={(event) => setQuantity(item.id, Number(event.target.value))} /></label>
              <strong>{formatPrice(item.price * item.quantity)}</strong>
              <button className="plain-button" disabled={cartLoading} onClick={() => removeFromCart(item.id)}>Remove</button>
            </article>
          ))}</div>
          <div className="cart-summary"><strong>Subtotal {formatPrice(total)}</strong><a className="button button-primary" href="/checkout">Checkout</a></div>
        </>
      )}
    </section>
  );
}
