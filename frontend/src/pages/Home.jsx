import { useMemo, useRef } from "react";
import ProductCard from "../components/ProductCard.jsx";
import { useCart } from "../hooks/useCart.js";
import { useProducts } from "../hooks/useProducts.js";
import "../styles/Home.css";

export default function Home() {
  const { products, error: catalogError } = useProducts();
  const { addToCart, cartReady } = useCart();
  const bestsellerTrack = useRef(null);
  const categories = useMemo(() => [
    { name: "Goat", image: products[0]?.image || "/mekala-logo.png", detail: "Curry cuts & boneless", href: "/category/Goat" },
    { name: "Sheep", image: products[1]?.image || "/mekala-logo.png", detail: "Chops, shoulder & more", href: "/category/Sheep" },
    { name: "Mutton", image: products[3]?.image || "/mekala-logo.png", detail: "Mince & family favourites", href: "/category/Mutton" },
    { name: "All cuts", image: products[4]?.image || "/mekala-logo.png", detail: "Browse the whole counter", href: "/shop" },
  ], [products]);

  function showMoreCuts() {
    bestsellerTrack.current?.scrollBy({ left: bestsellerTrack.current.clientWidth * 0.75, behavior: "smooth" });
  }

  return (
    <div className="home-page">
      {catalogError && <p className="catalog-load-error" role="alert">The product catalog could not be refreshed: {catalogError}</p>}
      <section className="category-shortcuts" aria-label="Shop by category">
        <div className="category-shortcut-list">
          {categories.map((category) => (
            <a
              className="category-shortcut"
              href={category.href}
              key={category.name}
            >
              <span className="category-shortcut-image">
                <img src={category.image} alt={`${category.name} cuts`} loading="lazy" decoding="async" />
              </span>
              <span className="category-shortcut-copy">
                <span className="category-shortcut-name">{category.name}</span>
                <span className="category-shortcut-detail">{category.detail}</span>
              </span>
              <span className="category-shortcut-arrow" aria-hidden="true">→</span>
            </a>
          ))}
        </div>
      </section>

      <section className="hero-banner">
        <div className="hero-banner-copy">
          <p className="hero-premium-label"><span aria-hidden="true" /> PREMIUM HALAL SELECTION · SIDDIPET</p>
          <h1>Fresh goat &amp; sheep cuts in Siddipet</h1>
          <p className="hero-description">Choose goat, sheep, and mutton cuts prepared to order with clear counter weights. Book pickup from our Siddipet counter or choose local delivery at checkout.</p>
          <div className="hero-actions">
            <a className="button button-primary" href="/products">Shop all cuts <span aria-hidden="true">→</span></a>
            <a className="hero-secondary-link" href="/about">Meet our butcher shop →</a>
          </div>
          <div className="hero-details" aria-label="Store assurances">
            <span>100% HALAL CERTIFIED</span>
            <span>EXACT COUNTER WEIGHT</span>
            <span>SAME-DAY &amp; SCHEDULED DELIVERY</span>
          </div>
        </div>
        <div className="hero-photo">
          <img
            className="hero-banner-image"
            src="https://images.unsplash.com/photo-1607623814075-e51df1bdc82f?auto=format&fit=crop&w=1400&q=85"
            alt="Freshly prepared goat and sheep cuts from Mekala.Store"
            decoding="async"
          />
          <div className="hero-photo-note">
            <span>SIDDIPET COUNTER</span>
            <strong>Cut fresh every morning</strong>
            <span>Opposite Yellamma Temple, Indiramma Colony · Open daily for pickup &amp; delivery</span>
          </div>
        </div>
      </section>

      <section className="bestsellers-section" aria-labelledby="bestsellers-title">
        <div className="section-heading section-heading-row">
          <div>
            <h2 id="bestsellers-title">Cuts from our counter</h2>
            <p className="bestsellers-intro">Browse the available goat, sheep, and mutton selection.</p>
          </div>
          <div className="bestseller-actions">
            <a className="text-link" href="/products">Explore all cuts <span aria-hidden="true">→</span></a>
            <button className="bestseller-next" type="button" onClick={showMoreCuts} aria-label="Show more cuts">
              <svg viewBox="0 0 24 24" aria-hidden="true"><path d="m9 5 7 7-7 7" /></svg>
            </button>
          </div>
        </div>
        <div className="bestseller-grid" ref={bestsellerTrack}>
          {products.map((product) => (
            <ProductCard disabled={!cartReady} key={product.id} product={product} onAdd={addToCart} />
          ))}
        </div>
      </section>

      <section className="story-banner">
        <div className="story-image-wrap">
          <img
            src="https://images.unsplash.com/photo-1607623814075-e51df1bdc82f?auto=format&fit=crop&w=900&q=85"
            alt="Freshly prepared cuts ready for the family table"
            loading="lazy"
          />
        </div>
        <div className="story-copy">
          <p className="eyebrow">THE MEKALA STORY</p>
          <h2>Our Story</h2>
          <p>Mekala.Store makes it easy to shop the cuts you cook most: goat curry pieces, boneless cuts, sheep chops, and slow-cook favourites. Every order starts with careful selection and preparation.</p>
          <a className="button button-secondary" href="/about">Read our story <span aria-hidden="true">→</span></a>
        </div>
      </section>

      <section className="home-order-guide" aria-labelledby="home-order-guide-title">
        <div className="home-order-guide-heading">
          <p className="eyebrow">A SIMPLE WAY TO ORDER</p>
          <h2 id="home-order-guide-title">From the counter to your table.</h2>
          <p>Choose your cuts, pick your preferred date, then follow each order update from your account.</p>
          <a className="text-link" href="/my-orders">Go to my orders <span aria-hidden="true">→</span></a>
        </div>
        <div className="home-order-steps">
          <article className="home-order-step">
            <span className="home-order-step-number">01</span>
            <h3>Choose your cuts</h3>
            <p>Review product details, weights, and prices before adding to your basket.</p>
            <a href="/products">Browse the counter <span aria-hidden="true">→</span></a>
          </article>
          <article className="home-order-step">
            <span className="home-order-step-number">02</span>
            <h3>Pick date &amp; checkout</h3>
            <p>Choose today or any upcoming date, pickup or delivery, and pay online, COD, or via WhatsApp.</p>
            <a href="/checkout">How checkout works <span aria-hidden="true">→</span></a>
          </article>
          <article className="home-order-step">
            <span className="home-order-step-number">03</span>
            <h3>Follow your order</h3>
            <p>See confirmation, preparation, and delivery progress in your account.</p>
            <a href="/my-orders">Track an order <span aria-hidden="true">→</span></a>
          </article>
        </div>
      </section>

      <section className="home-rewards-callout" aria-labelledby="home-rewards-title">
        <div className="home-rewards-copy">
          <p className="eyebrow">A LITTLE EXTRA FOR COMING BACK</p>
          <h2 id="home-rewards-title">Rewards for your first three completed orders.</h2>
          <p>Verify your phone number to unlock order rewards. Your next eligible reward is shown at checkout.</p>
          <a className="button button-light" href="/rewards">Explore rewards <span aria-hidden="true">→</span></a>
        </div>
        <div className="home-reward-tiers" aria-label="First three order reward tiers">
          <div><span>1st order</span><strong>30%</strong></div>
          <div><span>2nd order</span><strong>20%</strong></div>
          <div><span>3rd order</span><strong>10%</strong></div>
        </div>
      </section>

      <section className="home-local-section" aria-labelledby="home-local-title">
        <div>
          <p className="eyebrow">YOUR LOCAL MEAT COUNTER</p>
          <h2 id="home-local-title">Order fresh cuts from Mekala.Store in Siddipet</h2>
          <p>Shop goat curry cuts, boneless goat, sheep chops, and mutton favourites online. Select pickup at our counter opposite Yellamma Temple in Indiramma Colony, or check delivery options for your area during checkout.</p>
        </div>
        <div className="home-local-actions">
          <a className="button button-primary" href="/products">Browse all cuts <span aria-hidden="true">→</span></a>
          <a className="home-local-address" href="https://maps.google.com/?q=Opposite+Yellamma+Temple,+Indiramma+Colony,+Siddipet,+Telangana" target="_blank" rel="noreferrer">
            <span aria-hidden="true">⌖</span>
            <span><strong>Visit our counter</strong><small>Opposite Yellamma Temple, Indiramma Colony, Siddipet</small></span>
          </a>
        </div>
      </section>
    </div>
  );
}
