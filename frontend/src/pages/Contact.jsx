import { useState } from "react";

export default function Contact() {
  const [statusMessage, setStatusMessage] = useState("");

  function handleSubmit(event) {
    event.preventDefault();
    const formData = new FormData(event.currentTarget);
    const name = String(formData.get("name") || "").trim();
    const email = String(formData.get("email") || "").trim();
    const inquiry = String(formData.get("message") || "").trim();
    const text = encodeURIComponent(`Hi Mekala.Store, I'm ${name} (${email}). ${inquiry}`);
    window.open(`https://wa.me/917799272575?text=${text}`, "_blank", "noopener,noreferrer");
    setStatusMessage("Opened WhatsApp with your message. You can also call +91 7799272575 directly.");
  }

  return (
    <section className="content-page">
      <nav aria-label="Breadcrumb" className="breadcrumbs">
        <a href="/">Home</a>
        <span aria-hidden="true">/</span>
        <span aria-current="page">Contact</span>
      </nav>
      <p className="eyebrow">WE&apos;RE HERE TO HELP</p>
      <h1>Contact Mekala.Store</h1>
      <div className="contact-layout">
        <aside className="contact-info-card" aria-label="Store contact information">
          <h2>Visit or reach our counter</h2>
          <p className="muted-copy small-copy">
            Have a custom cut request, bulk booking, or order tracking question? Reach us directly.
          </p>
          <ul className="contact-detail-list">
            <li>
              <span>Phone &amp; WhatsApp</span>
              <a href="tel:+917799272575">+91 7799272575</a>
            </li>
            <li>
              <span>Email</span>
              <a href="mailto:srikanthmekala500@gmail.com">srikanthmekala500@gmail.com</a>
            </li>
            <li>
              <span>Store Counter</span>
              <address>Opposite Yellamma Temple, Indiramma Colony, Siddipet, Telangana</address>
            </li>
          </ul>
          <a className="button button-primary" href="https://wa.me/917799272575" target="_blank" rel="noreferrer">
            Chat on WhatsApp
          </a>
        </aside>

        <form className="form-card" onSubmit={handleSubmit}>
          <label>Your name<input name="name" autoComplete="name" required /></label>
          <label>Email address<input name="email" type="email" autoComplete="email" required /></label>
          <label>How can we help?<textarea name="message" rows="4" placeholder="Tell us about your order, cut preference, or question..." required /></label>
          {statusMessage && <p className="success-message" role="status">{statusMessage}</p>}
          <button className="button button-primary" type="submit">Send via WhatsApp</button>
        </form>
      </div>
    </section>
  );
}
