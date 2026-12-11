import { useCallback, useState } from "react";
import { formatPrice } from "../utils/formatPrice.js";
import { useCart } from "../hooks/useCart.js";
import {
  formatWeight,
  getPriceForWeight,
  getProductWeightInGrams,
} from "../utils/productCustomization.js";
import ProductCustomizationModal from "./ProductCustomizationModal.jsx";

export default function ProductCard({ product, onAdd, disabled = false }) {
  const { items, setQuantity, removeFromCart } = useCart();
  const [customizationOpen, setCustomizationOpen] = useState(false);
  const [selectedWeight, setSelectedWeight] = useState(500);
  const closeCustomization = useCallback(() => setCustomizationOpen(false), []);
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
  const selectedWeightPrice = getPriceForWeight(product, selectedWeight);
  const selectedOriginalPrice = product.originalPrice
    ? Math.round((product.originalPrice * selectedWeight) / getProductWeightInGrams(product))
    : 0;

  return (
    <article className="product-card">
      <a className="product-image-wrap" href={productPath}>
        <img src={product.image} alt={`${product.name} — ${product.weight} ${product.category} cut`} loading="lazy" decoding="async" />
        {(product.badge || discountPercent > 0) && (
          <span className="product-badge">{product.badge || `${discountPercent}% OFF`}</span>
        )}
        <span className="product-fresh-mark" aria-label="Fresh cut">
          <span aria-hidden="true">✓</span> Fresh
        </span>
      </a>
      <div className="product-info">
        <div className="product-heading">
          <p className="product-category">{product.category}</p>
          <a className="product-name" href={productPath}>{product.name}</a>
        </div>
        <div className="product-buy">
          <div className="product-price-selection">
            <span className="product-weight-label">Choose weight</span>
            <div className="product-weight-options" role="group" aria-label={`Choose weight for ${product.name}`}>
              {[250, 500, 1000].map((weight) => (
                <button
                  aria-pressed={selectedWeight === weight}
                  className={selectedWeight === weight ? "is-selected" : ""}
                  key={weight}
                  onClick={() => setSelectedWeight(weight)}
                  type="button"
                >
                  {formatWeight(weight)}
                </button>
              ))}
            </div>
          </div>
          <div className="product-purchase">
            <div className="product-price">
              <strong className="product-selected-price" aria-live="polite">
                {formatPrice(selectedWeightPrice)}
              </strong>
              {selectedOriginalPrice > selectedWeightPrice && <del>{formatPrice(selectedOriginalPrice)}</del>}
            </div>
            {quantity > 0 ? (
              <div className="quantity-stepper" aria-label={`Quantity for ${product.name}`}>
                <button type="button" disabled={disabled} onClick={decreaseQuantity} aria-label={`Decrease ${product.name} quantity`}>−</button>
                <span aria-live="polite">{quantity}</span>
                <button type="button" disabled={disabled} onClick={() => void setQuantity(product.id, quantity + 1)} aria-label={`Increase ${product.name} quantity`}>+</button>
              </div>
            ) : (
              <button className="add-button" disabled={disabled} onClick={() => setCustomizationOpen(true)} aria-label={`Customize ${product.name} before adding to cart`}>
                <span>Add</span>
                <span aria-hidden="true">+</span>
              </button>
            )}
          </div>
        </div>
      </div>
      {customizationOpen && (
        <ProductCustomizationModal
          onAdd={onAdd}
          onClose={closeCustomization}
          initialWeightGrams={selectedWeight}
          product={product}
        />
      )}
    </article>
  );
}
