import { formatPrice } from "../utils/formatPrice.js";
import { useCart } from "../hooks/useCart.js";

export default function ProductCard({ product, onAdd, disabled = false }) {
  const { items, setQuantity, removeFromCart } = useCart();
  const cartItem = items.find((item) => item.id === product.id);
  const quantity = cartItem?.quantity || 0;
  const productPath = `/product/${encodeURIComponent(product.name.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/(^-|-$)/g, ""))}`;

  const decreaseQuantity = () => {
    if (quantity <= 1) {
      void removeFromCart(product.id);
    } else {
      void setQuantity(product.id, quantity - 1);
    }
  };

  const discountPercent = product.originalPrice > product.price
    ? Math.round((1 - product.price / product.originalPrice) * 100)
    : 0;

  return (
    <article className="product-card">
      <a className="product-image-wrap" href={productPath}>
        <img src={product.image} alt={`${product.name} — ${product.weight} ${product.category} cut`} loading="lazy" decoding="async" />
        {(product.badge || discountPercent > 0) && (
          <span className="product-badge">{product.badge || `${discountPercent}% OFF`}</span>
        )}
      </a>
      <div className="product-info">
        <div>
          <p className="product-category">{product.category}</p>
          <a className="product-name" href={productPath}>{product.name}</a>
          <p className="product-weight">{product.weight}</p>
        </div>
        <div className="product-buy">
          <strong>{formatPrice(product.price)}</strong>
          {product.originalPrice && <del>{formatPrice(product.originalPrice)}</del>}
          {quantity > 0 ? (
            <div className="quantity-stepper" aria-label={`Quantity for ${product.name}`}>
              <button type="button" disabled={disabled} onClick={decreaseQuantity} aria-label={`Decrease ${product.name} quantity`}>−</button>
              <span aria-live="polite">{quantity}</span>
              <button type="button" disabled={disabled} onClick={() => void setQuantity(product.id, quantity + 1)} aria-label={`Increase ${product.name} quantity`}>+</button>
            </div>
          ) : (
            <button className="add-button" disabled={disabled} onClick={() => onAdd(product)} aria-label={`Add ${product.name} to cart`}>Add</button>
          )}
        </div>
      </div>
    </article>
  );
}
