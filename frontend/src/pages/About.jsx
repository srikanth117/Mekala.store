export default function About() {
  return (
    <article className="content-page">
      <nav aria-label="Breadcrumb" className="breadcrumbs">
        <a href="/">Home</a>
        <span aria-hidden="true">/</span>
        <span aria-current="page">About</span>
      </nav>
      <div className="narrow-page">
        <p className="eyebrow">OUR BUTCHER SHOP · SIDDIPET</p>
        <h1>Sheep and goat cuts prepared for every kind of table.</h1>
        <p className="muted-copy">
          Mekala.Store brings neighborhood butcher precision online. From bone-in goat curry pieces and boneless biryani cubes
          to tender sheep rib chops and fresh mutton mince, every portion is cut clean, weighed transparently, and packed chilled.
        </p>
      </div>
      <div className="info-card-grid">
        <section className="info-card">
          <h2>Cut fresh to order</h2>
          <p>Portions are trimmed for your cooking style—curry, fry, roast, or slow-cook—instead of sitting pre-packed for days.</p>
        </section>
        <section className="info-card">
          <h2>Honest counter weights</h2>
          <p>Every pack lists clear net weights (500 g or 1 kg) and straightforward pricing before you add it to your basket.</p>
        </section>
        <section className="info-card">
          <h2>Siddipet pickup &amp; daily delivery</h2>
          <p>Pick up directly opposite Yellamma Temple, Indiramma Colony, Siddipet, or schedule fresh doorstep delivery any day.</p>
        </section>
      </div>
      <div className="hero-actions">
        <a className="button button-primary" href="/products">Explore the counter</a>
        <a className="text-link" href="/contact">Contact our counter →</a>
      </div>
    </article>
  );
}
