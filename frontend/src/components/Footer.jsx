import "../styles/Footer.css";

const highlights = [
  {
    title: "Sheep & goat focus",
    description: "Explore cuts across goat, sheep, and mutton.",
    icon: <><path d="M4 15c2-1 3-4 4-6l4-3 4 2 4 1-1 4-4 1-2 4H8l-1-3H4Z" /><path d="m8 9 2 2m5-3 1 4m-7 7v2m6-2v2" /></>,
  },
  {
    title: "Cuts for your cooking",
    description: "Find curry cuts, chops, mince, and boneless options.",
    icon: <><path d="M5 19 19 5m-2-2 4 4M3 17l4 4" /><path d="m8 16 2 2m2-6 2 2m2-6 2 2" /></>,
  },
  {
    title: "Details up front",
    description: "Review product descriptions, weights, and prices as you shop.",
    icon: <><path d="M5 4h14v16H5z" /><path d="M8 8h8M8 12h8M8 16h5" /></>,
  },
  {
    title: "Browse with ease",
    description: "Shop by category or explore the full butcher counter.",
    icon: <><path d="M4 6h16M4 12h16M4 18h16" /><circle cx="7" cy="6" r="1" /><circle cx="7" cy="12" r="1" /><circle cx="7" cy="18" r="1" /></>,
  },
  {
    title: "Keep your cart handy",
    description: "Add your picks and review them in one place.",
    icon: <><path d="M3 4h2l2 12h11l2-8H6" /><circle cx="9" cy="20" r="1.5" /><circle cx="17" cy="20" r="1.5" /></>,
  },
  {
    title: "Get to know Mekala",
    description: "Read about the shop and how we think about good food.",
    icon: <><path d="M12 21s-8-4.5-8-11a4.5 4.5 0 0 1 8-2.8A4.5 4.5 0 0 1 20 10c0 6.5-8 11-8 11Z" /><path d="M8 12h8" /></>,
  },
];

export default function Footer() {
  return (
    <footer className="store-footer">
      <div className="footer-main">
        <section className="footer-connect" aria-labelledby="footer-connect-title">
          <p className="footer-eyebrow">KEEP IN TOUCH</p>
          <h2 id="footer-connect-title">Let’s Connect</h2>
          <p className="footer-intro">Questions about our cuts or the store? Explore the shop, read our story, or visit the contact page.</p>

          <div className="footer-links">
            <a className="footer-link-row" href="/products">
              <span>THE COUNTER</span><strong>Browse all cuts <span aria-hidden="true">→</span></strong>
            </a>
            <a className="footer-link-row" href="/order-tracking">
              <span>ORDER HELP</span><strong>Track an order <span aria-hidden="true">→</span></strong>
            </a>
            <a className="footer-link-row" href="/about">
              <span>OUR STORY</span><strong>Meet Mekala <span aria-hidden="true">→</span></strong>
            </a>
            <a className="footer-link-row" href="/contact">
              <span>SUPPORT</span><strong>Visit the contact page <span aria-hidden="true">→</span></strong>
            </a>
          </div>

          <div className="footer-actions">
            <a className="footer-action-primary" href="/contact">Contact us <span aria-hidden="true">→</span></a>
            <a className="footer-action-secondary" href="/products">Shop cuts</a>
          </div>
        </section>

        <section className="footer-promise" aria-labelledby="footer-promise-title">
          <p className="footer-eyebrow">OUR PROMISE</p>
          <h2 id="footer-promise-title">Why shop Mekala.Store?</h2>
          <div className="footer-highlight-grid">
            {highlights.map((highlight) => (
              <article className="footer-highlight" key={highlight.title}>
                <svg aria-hidden="true" viewBox="0 0 24 24">{highlight.icon}</svg>
                <h3>{highlight.title}</h3>
                <p>{highlight.description}</p>
              </article>
            ))}
          </div>
        </section>
      </div>

      <div className="footer-bottom">
        <a className="brand footer-brand" href="/" aria-label="Mekala Store home">
          <img alt="" className="brand-mark" src="/mekala-logo.png" />
          <span>Mekala<span className="brand-dot">.</span>Store</span>
        </a>
        <nav className="footer-bottom-links" aria-label="Footer navigation">
          <a href="/products">Shop</a>
          <a href="/about">About</a>
          <a href="/contact">Contact</a>
        </nav>
        <span className="footer-copyright">© {new Date().getFullYear()} Mekala.Store</span>
      </div>
    </footer>
  );
}
