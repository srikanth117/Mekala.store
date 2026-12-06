import { useAuth } from "../hooks/useAuth.js";
import "../styles/AccountPages.css";

const accountLinks = [
  { label: "My profile", href: "/my-profile" },
  { label: "My addresses", href: "/my-addresses" },
  { label: "Orders", href: "/my-orders" },
  { label: "Track order", href: "/order-tracking" },
  { label: "Payments", href: "/payments" },
  { label: "Rewards", href: "/rewards" },
  { label: "My offers", href: "/my-offers" },
];

export default function AccountPage({ title, description, children }) {
  const { user } = useAuth();

  return (
    <section className="content-page account-page">
      <header className="account-page-heading">
        <p className="eyebrow">YOUR ACCOUNT</p>
        <h1>{title}</h1>
        {description && <p>{description}</p>}
      </header>
      {user ? (
        <div className="account-page-layout">
          <nav aria-label="Account pages" className="account-page-nav">
            {accountLinks.map((link) => (
              <a
                aria-current={window.location.pathname === link.href ? "page" : undefined}
                className={window.location.pathname === link.href ? "is-active" : ""}
                href={link.href}
                key={link.href}
              >
                {link.label}
                <span aria-hidden="true">›</span>
              </a>
            ))}
          </nav>
          <div className="account-page-content">{children}</div>
        </div>
      ) : (
        <div className="empty-panel account-signin-panel">
          <h2>Sign in to your account</h2>
          <p>Sign in to manage your details and view your Mekala.Store account.</p>
          <a className="button button-primary" href="/login">Sign in</a>
        </div>
      )}
    </section>
  );
}
