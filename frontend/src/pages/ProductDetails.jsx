import { useCallback, useEffect, useMemo, useState } from "react";
import { useCart } from "../hooks/useCart.js";
import { useProducts } from "../hooks/useProducts.js";
import ProductCard from "../components/ProductCard.jsx";
import ProductCustomizationModal from "../components/ProductCustomizationModal.jsx";
import { formatPrice } from "../utils/formatPrice.js";
import {
  formatWeight,
  getPriceForWeight,
  getPricePerKilogram,
} from "../utils/productCustomization.js";
import { applySeo, buildBreadcrumbJsonLd, getSiteUrl } from "../utils/seo.js";

export default function ProductDetails() {
  const [customizationOpen, setCustomizationOpen] = useState(false);
  const [selectedWeight, setSelectedWeight] = useState(500);
  const closeCustomization = useCallback(() => setCustomizationOpen(false), []);
  const { products, error } = useProducts();
  const productId = new URLSearchParams(window.location.search).get("id");
  const product = products.find((item) => item.id === productId)
    || products.find((item) => item.name.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/(^-|-$)/g, "") === productId);
  const { addToCart, cartReady, items, setQuantity, removeFromCart } = useCart();
  const cartItem = items.find((item) => item.id === product?.id);
  const quantity = cartItem?.quantity || 0;
  const decreaseQuantity = () => {
    if (quantity <= 1) {
      void removeFromCart(product.id);
    } else {
      void setQuantity(product.id, quantity - 1);
    }
  };
  const otherProducts = useMemo(() => products.filter((item) => item.id !== product?.id).slice(0, 4), [product?.id, products]);
  useEffect(() => {
    if (!product) return;
    const siteUrl = getSiteUrl();
    const canonicalPath = `/product/${encodeURIComponent(product.name.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/(^-|-$)/g, ""))}`;
    applySeo({
      title: `${product.name} (${product.weight}) | Mekala.Store`,
      description: product.description || `Buy ${product.name} (${product.weight}) from Mekala.Store.`,
      path: canonicalPath,
      image: product.image || `${siteUrl}/mekala-logo.png`,
      type: "product",
      jsonLd: [
        buildBreadcrumbJsonLd([
          { name: "Home", path: "/" },
          { name: "Shop", path: "/products" },
          { name: product.category, path: `/category/${encodeURIComponent(product.category)}` },
          { name: product.name, path: canonicalPath },
        ], siteUrl),
        {
          "@context": "https://schema.org",
          "@type": "Product",
          name: product.name,
          description: product.description,
          image: product.image,
          sku: product.id,
          category: product.category,
          brand: { "@type": "Brand", name: "Mekala.Store" },
          additionalProperty: product.weight
            ? [{ "@type": "PropertyValue", name: "Net Weight", value: product.weight }]
            : undefined,
          offers: {
            "@type": "Offer",
            priceCurrency: "INR",
            price: product.price,
            availability: "https://schema.org/InStock",
            url: `${siteUrl}${canonicalPath}`,
            seller: { "@type": "Organization", name: "Mekala.Store" },
          },
        },
      ],
    });
  }, [product]);
  if (!product) return <section className="content-page"><h1>Cut not found</h1>{error && <p className="catalog-load-error" role="alert">{error}</p>}<a href="/products">Browse all cuts</a></section>;
  const discount = product.originalPrice > product.price
    ? Math.round((1 - product.price / product.originalPrice) * 100)
    : 0;
  const pricePerKilogram = getPricePerKilogram(product);
  const selectedPrice = getPriceForWeight(product, selectedWeight);
  const originalSelectedPrice = discount > 0
    ? getPriceForWeight(product, selectedWeight, product.originalPrice)
    : null;
  const originalPricePerKilogram = discount > 0
    ? getPricePerKilogram(product, product.originalPrice)
    : null;
  return (
    <section className="content-page product-detail-page">
      <nav aria-label="Breadcrumb" className="breadcrumbs">
        <a href="/">Home</a>
        <span aria-hidden="true">/</span>
        <a href="/products">Shop</a>
        <span aria-hidden="true">/</span>
        <a href={`/category/${encodeURIComponent(product.category)}`}>{product.category}</a>
        <span aria-hidden="true">/</span>
        <span aria-current="page">{product.name}</span>
      </nav>
      <a className="detail-back-link" href="/products"><span aria-hidden="true">←</span> Shop all cuts</a>
      {error && <p className="catalog-load-error" role="alert">The product catalog could not be refreshed: {error}</p>}
      <div className="detail-layout">
        <div className="detail-image-wrap">
          <img className="detail-image" src={product.image} alt={product.name} />
          {product.badge && <span className="detail-badge">{product.badge}</span>}
        </div>
        <div className="product-detail-copy">
          <p className="detail-fresh-badge"><span aria-hidden="true">✦</span> Freshly prepared</p>
          <h1>{product.name}</h1>
          <p className="detail-eyebrow">{product.category} cut</p>
          <p className="detail-description">{product.description}</p>
          <div className="detail-assurances" aria-label="Product assurances">
            <span><span aria-hidden="true">✓</span> Freshly selected</span>
            <span><span aria-hidden="true">✓</span> Butcher prepared</span>
            <span><span aria-hidden="true">✓</span> Local delivery</span>
          </div>
          <aside className="reward-offer-banner" aria-label="First-order reward">
            <span className="reward-offer-icon" aria-hidden="true">✦</span>
            <span className="reward-offer-copy">
              <strong>30% off your first order</strong>
              <small>Order eligibility is based on completed orders.</small>
            </span>
            <a href="/rewards">View rewards <span aria-hidden="true">→</span></a>
          </aside>
          <div className="detail-pricing">
            <div className="detail-weight-options" role="group" aria-label={`Choose weight for ${product.name}`}>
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
            <p className="detail-selected-price" aria-live="polite">
              <span>{formatWeight(selectedWeight)} price</span>
              <strong>{formatPrice(selectedPrice)}</strong>
              {originalSelectedPrice !== null && <del>{formatPrice(originalSelectedPrice)}</del>}
            </p>
          </div>
          {quantity > 0 ? (
            <div className="quantity-stepper detail-quantity-stepper" aria-label={`Quantity for ${product.name}`}>
              <button type="button" disabled={!cartReady} onClick={decreaseQuantity} aria-label={`Decrease ${product.name} quantity`}>−</button>
              <span aria-live="polite">{quantity}</span>
              <button type="button" disabled={!cartReady} onClick={() => void setQuantity(product.id, quantity + 1)} aria-label={`Increase ${product.name} quantity`}>+</button>
            </div>
          ) : (
            <button className="button button-primary detail-add-button" aria-label={`Customize ${product.name} before adding to basket`} disabled={!cartReady} onClick={() => setCustomizationOpen(true)}>
              <svg aria-hidden="true" viewBox="0 0 24 24">
                <path d="M3 4h2l2.2 11.2a2 2 0 0 0 2 1.6h8.9a2 2 0 0 0 1.9-1.4L22 8H6" />
                <circle cx="10" cy="21" r="1" />
                <circle cx="18" cy="21" r="1" />
              </svg>
              <span>Add to cart</span>
              <span aria-hidden="true">›</span>
            </button>
          )}
        </div>
      </div>
      <section className="bestsellers-section detail-recommendations" aria-labelledby="detail-recommendations-title">
        <div className="section-heading">
          <h2 id="detail-recommendations-title">Our current hits</h2>
          <p className="bestsellers-intro">Freshly prepared picks for meals worth sharing.</p>
        </div>
        <div className="bestseller-grid detail-recommendation-grid">
          {otherProducts.map((item) => (
            <ProductCard disabled={!cartReady} key={item.id} product={item} onAdd={addToCart} />
          ))}
        </div>
      </section>
      {customizationOpen && (
        <ProductCustomizationModal
          initialWeightGrams={selectedWeight}
          onAdd={addToCart}
          onClose={closeCustomization}
          product={product}
        />
      )}
    </section>
  );
}
