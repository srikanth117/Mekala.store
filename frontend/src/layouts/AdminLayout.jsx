import { useState } from "react";
import { useAdminAuth } from "../hooks/useAdminAuth.js";
import "../styles/Admin.css";

const adminLinks = [
  { label: "Overview", path: "/admin", icon: "grid" },
  { label: "Orders", path: "/admin/orders", icon: "orders" },
  { label: "Products", path: "/admin/products", icon: "products" },
  { label: "Customers", path: "/admin/customers", icon: "customers" },
];

function AdminIcon({ name }) {
  const icons = {
    grid: <><rect x="3" y="3" width="7" height="7" rx="1" /><rect x="14" y="3" width="7" height="7" rx="1" /><rect x="3" y="14" width="7" height="7" rx="1" /><rect x="14" y="14" width="7" height="7" rx="1" /></>,
    orders: <><path d="M5 3h14v18H5z" /><path d="M8 7h8M8 11h8M8 15h5" /></>,
    products: <><path d="M12 3 3.5 7.5 12 12l8.5-4.5L12 3Z" /><path d="M3.5 12 12 16.5l8.5-4.5M3.5 16.5 12 21l8.5-4.5" /></>,
    customers: <><circle cx="9" cy="8" r="3" /><circle cx="17" cy="9" r="2" /><path d="M3.5 20c.7-4 2.8-6 5.5-6s4.8 2 5.5 6M15 14c3.2 0 5 1.7 5.5 5" /></>,
  };
  return <svg viewBox="0 0 24 24" aria-hidden="true">{icons[name]}</svg>;
}

export default function AdminLayout({ children }) {
  const { user, signOut } = useAdminAuth();
  const [signOutError, setSignOutError] = useState("");

  async function handleSignOut() {
    setSignOutError("");
    try {
      await signOut();
    } catch (error) {
      setSignOutError(error.message || "Could not sign out.");
    }
  }

  return (
    <div className="admin-shell">
      <header className="admin-topbar">
        <a className="admin-brand" href="/" aria-label="Mekala Store homepage">
          <span className="admin-brand-mark">M</span>
          <span>Mekala<span>.</span>Store</span>
          <small>ADMIN</small>
        </a>
        <div className="admin-account">
          <div className="admin-account-copy">
            <strong>{user?.name || "Admin workspace"}</strong>
            <span>{user?.email || user?.phoneNumber || "Administrator"}</span>
          </div>
          {user && <button type="button" onClick={handleSignOut} aria-label="Sign out"><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M10 5H5v14h5M14 8l4 4-4 4M18 12H8" /></svg><span>Sign out</span></button>}
        </div>
      </header>
      <div className="admin-layout">
        <nav className="admin-nav" aria-label="Admin dashboard">
          <div className="admin-nav-heading"><p>WORKSPACE</p><span>Store operations</span></div>
          {adminLinks.map((link) => (
            <a
              aria-current={window.location.pathname.replace(/\/+$/, "") === link.path ? "page" : undefined}
              className={window.location.pathname.replace(/\/+$/, "") === link.path ? "is-active" : ""}
              href={link.path}
              key={link.path}
            >
              <span className="admin-nav-icon"><AdminIcon name={link.icon} /></span>
              <span>{link.label}</span>
              {link.path === "/admin/orders" && <small>LIVE</small>}
            </a>
          ))}
          <div className="admin-nav-spacer" />
          <a className="admin-store-link" href="/"><svg viewBox="0 0 24 24" aria-hidden="true"><path d="m15 18-6-6 6-6M9 12h11" /></svg><span>Back to store</span></a>
        </nav>
        <main className="admin-content">
          {signOutError && <p className="admin-error" role="alert">{signOutError}</p>}
          {children}
        </main>
      </div>
    </div>
  );
}
