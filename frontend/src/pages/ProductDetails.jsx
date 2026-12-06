import { useEffect, useMemo } from "react";
import { useCart } from "../hooks/useCart.js";
import { useProducts } from "../hooks/useProducts.js";
import ProductCard from "../components/ProductCard.jsx";
import { formatPrice } from "../utils/formatPrice.js";
import { applySeo, buildBreadcrumbJsonLd, getSiteUrl } from "../utils/seo.js";

export default function ProductDetails() {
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
          <h1>{product.name}</h1>
          <p className="detail-eyebrow"><span>{product.category}</span><span aria-hidden="true">·</span><span>{product.weight}</span></p>
          <div className="detail-pricing">
            <p className="detail-price">{formatPrice(product.price)}</p>
            {discount > 0 && (
              <>
                <del>{formatPrice(product.originalPrice)}</del>
                <span className="detail-discount">Save {discount}%</span>
              </>
            )}
          </div>
          <aside className="reward-offer-banner" aria-label="First-order reward">
            <span className="reward-offer-icon" aria-hidden="true">✦</span>
            <span className="reward-offer-copy">
              <strong>30% off your first order</strong>
              <small>Order eligibility is based on completed orders.</small>
            </span>
            <a href="/rewards">View rewards <span aria-hidden="true">→</span></a>
          </aside>
          <p className="detail-description">{product.description}</p>
          <div className="detail-assurances">
            <span><span aria-hidden="true">✓</span> Carefully selected</span>
            <span><span aria-hidden="true">✓</span> Butcher prepared</span>
          </div>
          {quantity > 0 ? (
            <div className="quantity-stepper detail-quantity-stepper" aria-label={`Quantity for ${product.name}`}>
              <button type="button" disabled={!cartReady} onClick={decreaseQuantity} aria-label={`Decrease ${product.name} quantity`}>−</button>
              <span aria-live="polite">{quantity}</span>
              <button type="button" disabled={!cartReady} onClick={() => void setQuantity(product.id, quantity + 1)} aria-label={`Increase ${product.name} quantity`}>+</button>
            </div>
          ) : (
            <button className="button button-primary detail-add-button" aria-label={`Add ${product.name} to basket`} disabled={!cartReady} onClick={() => addToCart(product)}>
              Add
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
    </section>
  );
}
