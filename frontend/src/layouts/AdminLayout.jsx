import { useEffect, useMemo, useRef, useState } from "react";
import { useAdminAuth } from "../hooks/useAdminAuth.js";
import { formatPrice } from "../utils/formatPrice.js";
import "../styles/Admin.css";

const adminGroups = [
  {
    label: "CORE",
    links: [
      { label: "Overview", path: "/admin", icon: "grid" },
      { label: "Orders", path: "/admin/orders", icon: "orders" },
      { label: "Products", path: "/admin/products", icon: "products" },
      { label: "Inventory", path: "/admin/inventory", icon: "inventory" },
      { label: "Categories", path: "/admin/categories", icon: "categories" },
    ],
  },
  {
    label: "GROWTH & CRM",
    links: [
      { label: "Customers", path: "/admin/customers", icon: "customers" },
      { label: "Discounts & Coupons", path: "/admin/discounts", icon: "discounts" },
      { label: "Shipping", path: "/admin/shipping", icon: "shipping" },
      { label: "Reports & Analytics", path: "/admin/reports", icon: "reports" },
    ],
  },
  {
    label: "SYSTEM",
    links: [
      { label: "Notifications", path: "/admin/notifications", icon: "notifications" },
      { label: "Settings & Security", path: "/admin/settings", icon: "settings" },
    ],
  },
];

function AdminIcon({ name }) {
  const icons = {
    grid: (
      <>
        <rect x="3" y="3" width="7" height="7" rx="1.5" />
        <rect x="14" y="3" width="7" height="7" rx="1.5" />
        <rect x="3" y="14" width="7" height="7" rx="1.5" />
        <rect x="14" y="14" width="7" height="7" rx="1.5" />
      </>
    ),
    orders: (
      <>
        <path d="M5 3h14v18H5z" />
        <path d="M8 7h8M8 11h8M8 15h5" />
      </>
    ),
    products: (
      <>
        <path d="M12 3 3.5 7.5 12 12l8.5-4.5L12 3Z" />
        <path d="M3.5 12 12 16.5l8.5-4.5M3.5 16.5 12 21l8.5-4.5" />
      </>
    ),
    customers: (
      <>
        <circle cx="9" cy="8" r="3" />
        <circle cx="17" cy="9" r="2" />
        <path d="M3.5 20c.7-4 2.8-6 5.5-6s4.8 2 5.5 6M15 14c3.2 0 5 1.7 5.5 5" />
      </>
    ),
    inventory: (
      <>
        <rect x="4" y="7" width="16" height="13" rx="2" />
        <path d="M8 7V5a2 2 0 0 1 2-2h4a2 2 0 0 1 2 2v2M4 12h16M10 12v2h4v-2" />
      </>
    ),
    categories: (
      <>
        <rect x="4" y="4" width="6" height="6" rx="1.2" />
        <rect x="14" y="4" width="6" height="6" rx="1.2" />
        <rect x="4" y="14" width="6" height="6" rx="1.2" />
        <rect x="14" y="14" width="6" height="6" rx="1.2" />
      </>
    ),
    discounts: (
      <>
        <path d="M20 13 13 20 4 11V4h7l9 9Z" />
        <circle cx="8" cy="8" r="1" />
      </>
    ),
    shipping: (
      <>
        <path d="M3 6h11v11H3zM14 10h4l3 3v4h-7z" />
        <circle cx="7.5" cy="19" r="1.5" />
        <circle cx="17.5" cy="19" r="1.5" />
      </>
    ),
    reports: (
      <>
        <path d="M4 19V5M4 19h17M8 15l4-4 3 2 5-6" />
      </>
    ),
    notifications: (
      <>
        <path d="M18 9a6 6 0 0 0-12 0c0 7-3 7-3 9h18c0-2-3-2-3-9M10 21h4" />
      </>
    ),
    settings: (
      <>
        <circle cx="12" cy="12" r="3" />
        <path d="m19.4 15 .1.1 1.2.9-1.2 2.1-1.4-.5a8 8 0 0 1-1.5.9l-.2 1.5h-2.4l-.3-1.5a8 8 0 0 1-1.6-.9l-1.4.5-1.2-2.1 1.2-.9a8 8 0 0 1 0-1.8l-1.2-.9 1.2-2.1 1.4.5a8 8 0 0 1 1.6-.9l.3-1.5h2.4l.2 1.5a8 8 0 0 1 1.5.9l1.4-.5 1.2 2.1-1.2.9a8 8 0 0 1 0 1.7Z" />
      </>
    ),
  };
  return <svg viewBox="0 0 24 24" aria-hidden="true">{icons[name]}</svg>;
}

export default function AdminLayout({
  children,
  currentPath: propPath,
  onNavigate,
  badges = {},
  quickData = {},
}) {
  const { user, signOut } = useAdminAuth();
  const [signOutError, setSignOutError] = useState("");
  const [navCollapsed, setNavCollapsed] = useState(false);
  const [mobileNavOpen, setMobileNavOpen] = useState(false);
  const [searchFocused, setSearchFocused] = useState(false);
  const [quickSearch, setQuickSearch] = useState(() => new URLSearchParams(window.location.search).get("search") || "");
  const [theme, setTheme] = useState(() => {
    try {
      return localStorage.getItem("mekala_admin_theme") === "dark" ? "dark" : "light";
    } catch {
      return "light";
    }
  });

  const searchInputRef = useRef(null);
  const searchWrapRef = useRef(null);

  const currentPath = (propPath || window.location.pathname).replace(/\/+$/, "") || "/admin";

  useEffect(() => {
    function handleKeyDown(event) {
      if (event.key === "/" && !["INPUT", "TEXTAREA", "SELECT"].includes(document.activeElement?.tagName)) {
        event.preventDefault();
        searchInputRef.current?.focus();
      } else if (event.key === "Escape") {
        setSearchFocused(false);
      }
    }
    function handleOutsideClick(event) {
      if (searchWrapRef.current && !searchWrapRef.current.contains(event.target)) {
        setSearchFocused(false);
      }
    }
    window.addEventListener("keydown", handleKeyDown);
    document.addEventListener("mousedown", handleOutsideClick);
    return () => {
      window.removeEventListener("keydown", handleKeyDown);
      document.removeEventListener("mousedown", handleOutsideClick);
    };
  }, []);

  function toggleTheme() {
    setTheme((prev) => {
      const next = prev === "dark" ? "light" : "dark";
      try {
        localStorage.setItem("mekala_admin_theme", next);
      } catch {
        // ignore storage errors
      }
      return next;
    });
  }

  function navigateTo(event, path) {
    if (event) event.preventDefault();
    setMobileNavOpen(false);
    setSearchFocused(false);
    if (onNavigate) {
      onNavigate(path);
    } else {
      window.location.assign(path);
    }
  }

  function toggleNavigation() {
    if (window.matchMedia("(max-width: 850px)").matches) {
      setMobileNavOpen((open) => !open);
    } else {
      setNavCollapsed((collapsed) => !collapsed);
    }
  }

  const quickHits = useMemo(() => {
    const query = quickSearch.trim().toLowerCase();
    if (!query || query.length < 2) return null;

    const orders = (quickData.orders || [])
      .filter((order) =>
        `${order.id} ${order.customerName || ""} ${order.phone || ""} ${order.email || ""}`
          .toLowerCase()
          .includes(query),
      )
      .slice(0, 4);

    const products = (quickData.products || [])
      .filter((product) =>
        `${product.name || ""} ${product.category || ""} ${product.id || ""}`
          .toLowerCase()
          .includes(query),
      )
      .slice(0, 4);

    const customers = (quickData.customers || [])
      .filter((customer) =>
        `${customer.displayName || ""} ${customer.email || ""} ${customer.phoneNumber || ""}`
          .toLowerCase()
          .includes(query),
      )
      .slice(0, 4);

    if (!orders.length && !products.length && !customers.length) return { empty: true };
    return { orders, products, customers };
  }, [quickSearch, quickData.orders, quickData.products, quickData.customers]);

  function submitQuickSearch(event) {
    event.preventDefault();
    const query = quickSearch.trim();
    if (!query) return;

    const searchablePaths = ["/admin/orders", "/admin/products", "/admin/customers"];
    const targetPath = searchablePaths.includes(currentPath) ? currentPath : "/admin/orders";
    navigateTo(null, `${targetPath}?search=${encodeURIComponent(query)}`);
  }

  async function handleSignOut() {
    setSignOutError("");
    try {
      await signOut();
    } catch (error) {
      setSignOutError(error.message || "Could not sign out.");
    }
  }

  const pendingBadge = Number(badges.pendingOrders || 0);
  const unreadNotifBadge = Number(badges.unreadNotifications || 0);
  const lowStockBadge = Number(badges.inventoryAlerts || 0);

  return (
    <div className="admin-shell" data-theme={theme}>
      <header className="admin-topbar">
        <div className="admin-topbar-start">
          <button
            className="admin-nav-toggle"
            type="button"
            onClick={toggleNavigation}
            aria-label="Toggle admin navigation"
            aria-expanded={window.matchMedia("(max-width: 850px)").matches ? mobileNavOpen : !navCollapsed}
          >
            <svg viewBox="0 0 24 24" aria-hidden="true">
              <path d="M4 6h16M4 12h16M4 18h16" />
            </svg>
          </button>
          <a className="admin-brand" href="/admin" onClick={(e) => navigateTo(e, "/admin")} aria-label="Mekala Store Admin">
            <span className="admin-brand-name">Mekala<span>.</span>Store</span>
            <small>ADMIN</small>
          </a>
        </div>

        <div className="admin-quick-search-wrap" ref={searchWrapRef}>
          <form className="admin-quick-search" role="search" onSubmit={submitQuickSearch}>
            <svg viewBox="0 0 24 24" aria-hidden="true">
              <circle cx="10.8" cy="10.8" r="6.3" />
              <path d="m16 16 4.2 4.2" />
            </svg>
            <input
              ref={searchInputRef}
              aria-label="Search admin records"
              placeholder="Search orders, products, SKU, customers..."
              value={quickSearch}
              onFocus={() => setSearchFocused(true)}
              onChange={(event) => {
                setQuickSearch(event.target.value);
                setSearchFocused(true);
              }}
            />
            {quickSearch ? (
              <button type="button" onClick={() => setQuickSearch("")} aria-label="Clear search">×</button>
            ) : (
              <kbd className="admin-kbd" aria-hidden="true">/</kbd>
            )}
          </form>

          {searchFocused && quickHits && (
            <div className="admin-quick-results" role="listbox">
              {quickHits.empty ? (
                <div className="admin-quick-empty">No matching orders, products, or customers.</div>
              ) : (
                <>
                  {quickHits.orders.length > 0 && (
                    <div className="admin-quick-group">
                      <p>Orders</p>
                      {quickHits.orders.map((order) => (
                        <button
                          key={order.id}
                          type="button"
                          onClick={() => navigateTo(null, `/admin/orders?search=${encodeURIComponent(order.id.slice(-8))}`)}
                        >
                          <span>#{String(order.id).slice(-8)} · {order.customerName || "Customer"}</span>
                          <strong>{formatPrice(order.total || 0)}</strong>
                        </button>
                      ))}
                    </div>
                  )}
                  {quickHits.products.length > 0 && (
                    <div className="admin-quick-group">
                      <p>Products</p>
                      {quickHits.products.map((product) => (
                        <button
                          key={product.id}
                          type="button"
                          onClick={() => navigateTo(null, `/admin/products?search=${encodeURIComponent(product.name)}`)}
                        >
                          <span>{product.name} · {product.weight}</span>
                          <strong>{formatPrice(product.price || 0)}</strong>
                        </button>
                      ))}
                    </div>
                  )}
                  {quickHits.customers.length > 0 && (
                    <div className="admin-quick-group">
                      <p>Customers</p>
                      {quickHits.customers.map((customer) => (
                        <button
                          key={customer.uid}
                          type="button"
                          onClick={() => navigateTo(null, `/admin/customers?search=${encodeURIComponent(customer.displayName || customer.email || customer.phoneNumber)}`)}
                        >
                          <span>{customer.displayName || customer.email || "Customer"}</span>
                          <strong>{customer.phoneNumber || "Profile"}</strong>
                        </button>
                      ))}
                    </div>
                  )}
                </>
              )}
            </div>
          )}
        </div>

        <div className="admin-topbar-end">
          <button
            className="admin-header-icon"
            type="button"
            onClick={(e) => navigateTo(e, "/admin/notifications")}
            aria-label="Open notifications"
            title="Notifications"
          >
            <svg viewBox="0 0 24 24" aria-hidden="true">
              <path d="M18 9a6 6 0 0 0-12 0c0 7-3 7-3 9h18c0-2-3-2-3-9M10 21h4" />
            </svg>
            {unreadNotifBadge > 0 && <span className="admin-icon-dot">{unreadNotifBadge > 99 ? "99+" : unreadNotifBadge}</span>}
          </button>

          <button
            className="admin-header-icon"
            type="button"
            onClick={toggleTheme}
            aria-label={theme === "dark" ? "Switch to light theme" : "Switch to dark theme"}
            title={theme === "dark" ? "Light mode" : "Dark mode"}
          >
            {theme === "dark" ? (
              <svg viewBox="0 0 24 24" aria-hidden="true">
                <circle cx="12" cy="12" r="4" />
                <path d="M12 2v2M12 20v2M4.93 4.93l1.41 1.41M17.66 17.66l1.41 1.41M2 12h2M20 12h2M6.34 17.66l-1.41 1.41M19.07 4.93l-1.41 1.41" />
              </svg>
            ) : (
              <svg viewBox="0 0 24 24" aria-hidden="true">
                <path d="M21 12.79A9 9 0 1 1 11.21 3a7 7 0 0 0 9.79 9.79Z" />
              </svg>
            )}
          </button>

          <div className="admin-account">
            <span className="admin-avatar" aria-hidden="true">
              {(user?.email || user?.name || "A").slice(0, 1).toUpperCase()}
            </span>
            <div className="admin-account-copy">
              <strong>{user?.email || user?.name || "Admin workspace"}</strong>
              <span>Super Admin</span>
            </div>
          </div>

          {user && (
            <button className="admin-logout-btn" type="button" onClick={handleSignOut} aria-label="Sign out">
              <svg viewBox="0 0 24 24" aria-hidden="true">
                <path d="M10 5H5v14h5M14 8l4 4-4 4M18 12H8" />
              </svg>
              <span>Logout</span>
            </button>
          )}
        </div>
      </header>

      <div className={`admin-layout${navCollapsed ? " is-nav-collapsed" : ""}${mobileNavOpen ? " is-mobile-nav-open" : ""}`}>
        {mobileNavOpen && (
          <button className="admin-nav-backdrop" type="button" aria-label="Close admin navigation" onClick={() => setMobileNavOpen(false)} />
        )}
        <nav className="admin-nav" aria-label="Admin dashboard">
          {adminGroups.map((group) => (
            <div className="admin-nav-group" key={group.label}>
              <p className="admin-nav-group-label">{group.label}</p>
              {group.links.map((link) => {
                const isActive = currentPath === link.path;
                const badgeCount =
                  link.path === "/admin/orders"
                    ? pendingBadge
                    : link.path === "/admin/notifications"
                      ? unreadNotifBadge
                      : link.path === "/admin/inventory"
                        ? lowStockBadge
                        : 0;
                return (
                  <a
                    aria-current={isActive ? "page" : undefined}
                    className={isActive ? "is-active" : ""}
                    href={link.path}
                    key={link.path}
                    onClick={(e) => navigateTo(e, link.path)}
                    title={navCollapsed ? link.label : undefined}
                  >
                    <span className="admin-nav-icon"><AdminIcon name={link.icon} /></span>
                    <span className="admin-nav-label">{link.label}</span>
                    {badgeCount > 0 && (
                      <small className={`admin-nav-badge${link.path === "/admin/orders" ? " is-primary" : ""}`}>
                        {badgeCount}
                      </small>
                    )}
                  </a>
                );
              })}
            </div>
          ))}
          <div className="admin-nav-spacer" />
          <a className="admin-store-link" href="/" onClick={() => setMobileNavOpen(false)}>
            <svg viewBox="0 0 24 24" aria-hidden="true">
              <path d="M3 9l9-6 9 6v11a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V9Z" />
              <path d="M9 22V12h6v10" />
            </svg>
            <span>View Storefront</span>
          </a>
        </nav>

        <main className="admin-content">
          {signOutError && <p className="admin-error" role="alert">{signOutError}</p>}
          {children}
        </main>
      </div>
    </div>
  );
}
