import { useEffect, useState } from "react";
import { createPortal } from "react-dom";
import SearchBar from "./SearchBar.jsx";
import { useAuth } from "../hooks/useAuth.js";
import { getCurrentDeliveryLocation } from "../services/currentLocationService.js";
import { getRewardProgress } from "../services/orderService.js";
import { lookupIndianPinCode } from "../services/pinCodeService.js";
import { formatPrice } from "../utils/formatPrice.js";
import "../styles/Navbar.css";

const locationStorageKey = "mekala-location-selection-v1";
const pickupLocation = "Opposite Yellamma Temple, Indiramma Colony, Siddipet, Telangana";
const defaultLocationSettings = {
  fulfillment: "Pickup",
  locations: { Pickup: pickupLocation, Delivery: "" },
};

function readLocationSettings() {
  try {
    const saved = window.localStorage.getItem(locationStorageKey);
    if (!saved) return { settings: defaultLocationSettings, error: "" };

    const data = JSON.parse(saved);
    if (!data || typeof data !== "object" || Array.isArray(data)) {
      throw new Error("Saved location preferences are invalid.");
    }

    return {
      settings: {
        fulfillment: data.fulfillment === "Pickup" ? "Pickup" : "Delivery",
        locations: {
          Pickup: typeof data.locations?.Pickup === "string" && data.locations.Pickup.trim() ? data.locations.Pickup : pickupLocation,
          Delivery: typeof data.locations?.Delivery === "string" ? data.locations.Delivery : "",
        },
      },
      error: "",
    };
  } catch (error) {
    return {
      settings: defaultLocationSettings,
      error: `Could not load your saved location: ${error.message}`,
    };
  }
}

const accountItems = [
  { label: "Home", href: "/", icon: "home", featured: true },
  { label: "Shop / Menu", href: "/products", icon: "shop", featured: true },
  { label: "My profile", href: "/my-profile", icon: "profile" },
  { label: "My Addresses", href: "/my-addresses", icon: "location" },
  { label: "Your Orders", href: "/my-orders", icon: "orders" },
  { label: "Payments", href: "/payments", icon: "payments" },
  { label: "Rewards", href: "/rewards", icon: "rewards" },
  { label: "My Offers", href: "/my-offers", icon: "offers" },
];

function AccountIcon({ name }) {
  const paths = {
    home: <><path d="m3 10 9-7 9 7" /><path d="M5 9v11h14V9m-9 11v-6h4v6" /></>,
    shop: <><rect x="4" y="4" width="6" height="6" rx="1" /><rect x="14" y="4" width="6" height="6" rx="1" /><rect x="4" y="14" width="6" height="6" rx="1" /><rect x="14" y="14" width="6" height="6" rx="1" /></>,
    profile: <><circle cx="12" cy="8" r="3.5" /><path d="M5 20c.7-3.5 3.2-5.3 7-5.3s6.3 1.8 7 5.3" /></>,
    location: <><path d="M19 10c0 5-7 11-7 11S5 15 5 10a7 7 0 1 1 14 0Z" /><circle cx="12" cy="10" r="2.2" /></>,
    orders: <><path d="M5 8h14l-1 12H6L5 8Z" /><path d="M9 9V6a3 3 0 0 1 6 0v3" /></>,
    payments: <><rect x="3" y="5" width="18" height="14" rx="2" /><path d="M3 10h18m-14 5h4" /></>,
    rewards: <><rect x="3" y="8" width="18" height="13" rx="2" /><path d="M12 8v13M3 12h18M12 8H8.5a2.5 2.5 0 1 1 2.5-2.5V8Zm0 0h3.5a2.5 2.5 0 1 0-2.5-2.5V8Z" /></>,
    offers: <><path d="m3 12 9-9h7v7l-9 9L3 12Z" /><circle cx="16" cy="8" r="1" /></>,
  };
  return <svg aria-hidden="true" viewBox="0 0 24 24">{paths[name]}</svg>;
}

export default function Navbar({ onOpenCart, cartCount, cartTotal }) {
  const { user, signOut } = useAuth();
  const [locationState, setLocationState] = useState(readLocationSettings);
  const [locationDraft, setLocationDraft] = useState(locationState.settings.locations[locationState.settings.fulfillment]);
  const [locationOpen, setLocationOpen] = useState(false);
  const [searchOpen, setSearchOpen] = useState(false);
  const [menuOpen, setMenuOpen] = useState(false);
  const [pinLookup, setPinLookup] = useState(null);
  const [selectedPostOffice, setSelectedPostOffice] = useState("0");
  const [pinLookupError, setPinLookupError] = useState("");
  const [pinLookupLoading, setPinLookupLoading] = useState(false);
  const [currentLocationLoading, setCurrentLocationLoading] = useState(false);
  const [signOutError, setSignOutError] = useState("");
  const [rewardProgress, setRewardProgress] = useState(null);
  const [rewardLoading, setRewardLoading] = useState(false);
  const [rewardError, setRewardError] = useState("");

  useEffect(() => {
    let active = true;
    if (!user) {
      setRewardProgress(null);
      setRewardLoading(false);
      setRewardError("");
      return () => { active = false; };
    }

    setRewardLoading(true);
    setRewardError("");
    getRewardProgress(user)
      .then((progress) => { if (active) setRewardProgress(progress); })
      .catch((error) => { if (active) setRewardError(error?.message || "Could not load rewards."); })
      .finally(() => { if (active) setRewardLoading(false); });
    return () => { active = false; };
  }, [user?.uid, user?.phoneNumber]);

  const { fulfillment, locations } = locationState.settings;
  const location = locations[fulfillment];
  const accountName = user?.displayName || user?.name || "Mekala member";
  const accountPhone = user?.phoneNumber || user?.phone || "";
  const accountContact = accountPhone || user?.email || "";
  const isAdminUser = Array.isArray(user?.labels) && user.labels.includes("admin");
  const currentPathname = typeof window !== "undefined" ? window.location.pathname : "/";
  const accountInitial = accountName === "Mekala member" ? "M" : accountName.trim().charAt(0).toUpperCase();
  const rewardsLeft = rewardProgress?.verifiedPhone
    ? Math.max(0, 3 - rewardProgress.completedOrders)
    : null;

  useEffect(() => {
    if (!menuOpen) return undefined;
    const onKeyDown = (event) => {
      if (event.key === "Escape") setMenuOpen(false);
    };
    window.addEventListener("keydown", onKeyDown);
    const previousOverflow = document.body.style.overflow;
    if (user) {
      document.body.style.overflow = "hidden";
    }
    return () => {
      window.removeEventListener("keydown", onKeyDown);
      document.body.style.overflow = previousOverflow;
    };
  }, [menuOpen, user]);

  function persistLocationSettings(settings) {
    try {
      window.localStorage.setItem(locationStorageKey, JSON.stringify(settings));
      setLocationState({ settings, error: "" });
    } catch (error) {
      setLocationState({
        settings,
        error: `Location is selected for this visit but could not be saved in this browser: ${error.message}`,
      });
    }
  }

  function selectFulfillment(option) {
    const selectedLocation = locations[option];
    persistLocationSettings({ ...locationState.settings, fulfillment: option });
    setLocationDraft(selectedLocation);
    setLocationOpen(!selectedLocation);
    setSearchOpen(false);
    setMenuOpen(false);
    setPinLookup(null);
    setPinLookupError("");
  }

  function toggleMenu() {
    setMenuOpen((open) => !open);
    setSearchOpen(false);
    setLocationOpen(false);
    setPinLookup(null);
    setPinLookupError("");
  }

  async function chooseLocation(event) {
    event.preventDefault();
    const formData = new FormData(event.currentTarget);
    const selectedLocation = formData.get("location")?.toString().trim();
    if (!selectedLocation) return;

    const isNumericPin = /^\d+$/.test(selectedLocation);
    if (fulfillment === "Delivery" && isNumericPin && !/^\d{6}$/.test(selectedLocation)) {
      setPinLookupError("Indian PIN codes contain 6 digits. Enter a 6-digit PIN or an area name.");
      return;
    }

    let locationToSave = selectedLocation;
    if (fulfillment === "Delivery" && /^\d{6}$/.test(selectedLocation)) {
      if (pinLookup?.pin !== selectedLocation) {
        setPinLookupLoading(true);
        setPinLookupError("");
        try {
          const postOffices = await lookupIndianPinCode(selectedLocation);
          setPinLookup({ pin: selectedLocation, postOffices });
          setSelectedPostOffice("0");
        } catch (error) {
          setPinLookupError(error.message || "Could not look up that PIN code. Please try again.");
        } finally {
          setPinLookupLoading(false);
        }
        return;
      }

      const postOffice = pinLookup.postOffices[Number(selectedPostOffice)];
      if (!postOffice) {
        setPinLookupError("Select an area from the PIN code results.");
        return;
      }
      locationToSave = `${postOffice.name}, ${postOffice.district}, ${postOffice.state} · ${postOffice.pinCode}`;
    }

    persistLocationSettings({
      ...locationState.settings,
      locations: { ...locations, [fulfillment]: locationToSave },
    });
    setLocationDraft(locationToSave);
    setLocationOpen(false);
  }

  async function fillCurrentLocation() {
    setCurrentLocationLoading(true);
    setPinLookupError("");
    setPinLookup(null);
    try {
      setLocationDraft(await getCurrentDeliveryLocation());
    } catch (error) {
      setPinLookupError(error.message || "Could not get your current location. Enter your area manually.");
    } finally {
      setCurrentLocationLoading(false);
    }
  }

  function toggleAccountMenu() {
    setMenuOpen((open) => !open);
    setSearchOpen(false);
    setLocationOpen(false);
    setPinLookup(null);
    setPinLookupError("");
  }

  function openLocationPicker() {
    setLocationDraft(location);
    setLocationOpen((open) => !open);
    setSearchOpen(false);
    setMenuOpen(false);
    setPinLookup(null);
    setPinLookupError("");
  }

  async function handleSignOut() {
    try {
      await signOut();
      setSignOutError("");
      setMenuOpen(false);
    } catch (error) {
      setSignOutError(error?.message || "Could not log out. Please try again.");
    }
  }

  return (
    <header className="site-header">
      <div className="utility-bar" aria-label="Store contact and certification">
        <div className="utility-bar-inner">
          <div className="utility-contact">
            <a href="tel:+917799272575">
              <svg viewBox="0 0 24 24" aria-hidden="true"><path d="M7.3 3H4.8A1.8 1.8 0 0 0 3 4.8 16.2 16.2 0 0 0 19.2 21a1.8 1.8 0 0 0 1.8-1.8v-2.5l-4.2-1.2-1.1 2.2a13.4 13.4 0 0 1-8.4-8.4l2.2-1.1L7.3 3Z" /></svg>
              <span>7799272575</span>
            </a>
            <a href="mailto:srikanthmekala500@gmail.com">
              <svg viewBox="0 0 24 24" aria-hidden="true"><rect x="3" y="5" width="18" height="14" rx="2" /><path d="m4 7 8 6 8-6" /></svg>
              <span>srikanthmekala500@gmail.com</span>
            </a>
          </div>
          <div className="utility-actions">
            <a className="utility-social" href="https://www.instagram.com/" target="_blank" rel="noreferrer" aria-label="Instagram">
              <svg viewBox="0 0 24 24" aria-hidden="true"><rect x="3" y="3" width="18" height="18" rx="5" /><circle cx="12" cy="12" r="4" /><circle cx="17.5" cy="6.5" r=".8" /></svg>
            </a>
            <a className="utility-social" href="https://wa.me/917799272575" target="_blank" rel="noreferrer" aria-label="WhatsApp">
              <svg viewBox="0 0 24 24" aria-hidden="true"><path d="M20 11.7a8 8 0 0 1-11.8 7L4 20l1.3-4A8 8 0 1 1 20 11.7Z" /><path d="M8.5 7.5c.4 3.4 2.6 5.6 6 6l1.2-1.2c.2-.2.5-.3.7-.2l2 .8c-.2 2-1.3 3-3 3-4.7-.2-8.7-4.2-8.9-8.9 0-1.7 1-2.8 3-3l.8 2c.1.3 0 .5-.2.7l-1.6.8Z" /></svg>
            </a>
          </div>
        </div>
      </div>
      <div className="navbar">
        <a className="brand" href="/" aria-label="Mekala Store home">
          <img alt="" className="brand-mark" src="/mekala-logo.png" />
          <span>Mekala<span className="brand-dot">.</span>Store</span>
        </a>
        <div className="fulfillment-switch" role="group" aria-label="Order fulfillment">
          {["Pickup", "Delivery"].map((option) => (
            <button
              aria-pressed={fulfillment === option}
              className={fulfillment === option ? "fulfillment-option is-selected" : "fulfillment-option"}
              disabled={currentLocationLoading}
              key={option}
              onClick={() => selectFulfillment(option)}
              type="button"
            >
              {option}
            </button>
          ))}
        </div>
        <div className="location-wrap">
          <button
            aria-expanded={locationOpen}
            aria-controls={locationOpen ? "location-picker" : undefined}
            aria-label={location ? `${fulfillment} location: ${location}. Change location` : `Select ${fulfillment.toLowerCase()} location`}
            className="location-select"
            onClick={openLocationPicker}
            type="button"
          >
            <svg viewBox="0 0 24 24" aria-hidden="true"><path d="M19 10c0 5-7 11-7 11S5 15 5 10a7 7 0 1 1 14 0Z" /><circle cx="12" cy="10" r="2.2" /></svg>
            <span className="location-full">{location || `Select ${fulfillment.toLowerCase()} location`}</span>
            <span className="location-short">{location ? location.split(",").slice(-2).join(",").trim() : `Set ${fulfillment.toLowerCase()} location`}</span>
            <span className="location-chevron" aria-hidden="true">⌄</span>
          </button>
          {locationOpen && (
            <form aria-labelledby="location-picker-title" className="location-popover" id="location-picker" onSubmit={chooseLocation}>
              <div className="location-popover-heading">
                <h2 id="location-picker-title">Choose {fulfillment.toLowerCase()} location</h2>
                <p>{fulfillment === "Delivery" ? "Enter the area or PIN code where you’d like your order delivered." : "Enter the area or branch you’d like to pick up from."}</p>
              </div>
              <label htmlFor="order-location">{fulfillment === "Delivery" ? "Delivery area or PIN code" : "Pickup area or branch"}</label>
              <input
                autoComplete={fulfillment === "Delivery" ? "postal-code" : "off"}
                disabled={pinLookupLoading || currentLocationLoading}
                id="order-location"
                maxLength="100"
                name="location"
                onChange={(event) => {
                  setLocationDraft(event.target.value);
                  setPinLookup(null);
                  setPinLookupError("");
                }}
                placeholder={fulfillment === "Delivery" ? "e.g. Indiranagar or 560038" : "Enter pickup area or branch"}
                required
                value={locationDraft}
              />
              {fulfillment === "Pickup" && (
                <a
                  className="location-directions"
                  href={`https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(locationDraft || pickupLocation)}`}
                  rel="noreferrer"
                  target="_blank"
                >
                  View pickup location on map
                </a>
              )}
              {fulfillment === "Delivery" && (
                <>
                  <button
                    className="location-current"
                    disabled={pinLookupLoading || currentLocationLoading}
                    onClick={fillCurrentLocation}
                    type="button"
                  >
                    {currentLocationLoading ? "Finding your location..." : "Use my current location"}
                  </button>
                  <p className="location-picker-note">
                    Your browser will ask permission. GPS coordinates are sent to OpenStreetMap to find a readable address. Address data © <a href="https://www.openstreetmap.org/copyright" rel="noreferrer" target="_blank">OpenStreetMap contributors</a>.
                  </p>
                </>
              )}
              {pinLookup?.pin === locationDraft.trim() && (
                <div className="location-results">
                  <label htmlFor="post-office">Choose your area for {pinLookup.pin}</label>
                  <select id="post-office" onChange={(event) => setSelectedPostOffice(event.target.value)} value={selectedPostOffice}>
                    {pinLookup.postOffices.map((office, index) => (
                      <option key={`${office.name}-${office.district}-${index}`} value={index}>
                        {office.name} · {office.district}, {office.state}
                      </option>
                    ))}
                  </select>
                </div>
              )}
              {pinLookupError && <p className="location-lookup-error" role="alert">{pinLookupError}</p>}
              <p className="location-picker-note">
                Enter an Indian 6-digit PIN to find postal areas, or type an area name. Store delivery availability isn’t verified.
              </p>
              <button className="location-apply" disabled={pinLookupLoading || currentLocationLoading} type="submit">
                {pinLookupLoading
                  ? "Finding location..."
                  : pinLookup?.pin === locationDraft.trim()
                    ? "Use this location"
                    : fulfillment === "Delivery" && /^\d{6}$/.test(locationDraft.trim())
                      ? "Find my location"
                      : `${location ? "Update" : "Set"} ${fulfillment.toLowerCase()} location`}
              </button>
            </form>
          )}
          {locationState.error && <p className="location-storage-error" role="status">{locationState.error}</p>}
        </div>
        <nav aria-label="Main navigation" className="primary-nav">
          <a aria-current={currentPathname.startsWith("/products") || currentPathname.startsWith("/shop") || currentPathname.startsWith("/category/") ? "page" : undefined} href="/products"><AccountIcon name="shop" /><span>Shop</span></a>
          <a aria-current={currentPathname === "/my-orders" ? "page" : undefined} href="/my-orders"><AccountIcon name="orders" /><span>Your Orders</span></a>
          <a aria-current={currentPathname === "/rewards" ? "page" : undefined} href="/rewards"><AccountIcon name="rewards" /><span>Rewards</span></a>
          <a aria-current={currentPathname === "/about" ? "page" : undefined} href="/about"><span>About</span></a>
        </nav>
        <div className="nav-actions">
          <button
            aria-expanded={searchOpen}
            aria-label="Search products"
            className={`toolbar-icon search-trigger${searchOpen ? " is-open" : ""}`}
            onClick={() => setSearchOpen((open) => !open)}
            type="button"
          >
            <svg viewBox="0 0 24 24" aria-hidden="true"><circle cx="10.8" cy="10.8" r="6.8" /><path d="m16 16 4 4" /></svg>
          </button>
          {user ? (
            <button
              aria-expanded={menuOpen}
              aria-label={`Open account menu for ${accountName}`}
              className="account-link"
              onClick={toggleAccountMenu}
              type="button"
            >
              <span className="account-avatar" aria-hidden="true">{accountInitial}</span>
              <span className="account-label">{accountName}</span>
            </button>
          ) : (
            <a className="account-link" href="/login" aria-label="Sign in">
              <span className="account-avatar" aria-hidden="true">M</span>
              <span className="account-label">Sign in</span>
            </a>
          )}
          <button className="toolbar-icon bag-button" onClick={onOpenCart} aria-label={`Open cart, ${cartCount} ${cartCount === 1 ? "item" : "items"}; ${formatPrice(cartTotal)}`}>
            <svg viewBox="0 0 24 24" aria-hidden="true"><path d="M5 8h14l-1 12H6L5 8Z" /><path d="M9 9V6a3 3 0 0 1 6 0v3" /></svg>
            <span className="bag-summary">
              <span>{cartCount} {cartCount === 1 ? "item" : "items"}</span>
              <strong>{formatPrice(cartTotal)}</strong>
            </span>
          </button>
          <button
            aria-expanded={menuOpen}
            aria-label={menuOpen ? "Close menu" : "Open menu"}
            className="menu-button"
            onClick={toggleMenu}
            type="button"
          >
            <svg viewBox="0 0 24 24" aria-hidden="true">
              {menuOpen
                ? <path d="m6 6 12 12M18 6 6 18" />
                : <path d="M4 7h16M4 12h16M4 17h16" />}
            </svg>
          </button>
        </div>
      </div>
      {searchOpen && <div className="toolbar-popover search-popover"><SearchBar /></div>}
      {menuOpen && !user && (
        <nav aria-label="Store menu" className="toolbar-popover menu-popover">
          <a href="/">Home</a>
          <a href="/products">Shop all cuts</a>
          <a href="/rewards">Rewards</a>
          <a href="/products?category=Goat">Goat</a>
          <a href="/products?category=Sheep">Sheep</a>
          <a href="/products?category=Mutton">Mutton</a>
          <a href="/about">Our butcher shop</a>
          <a href="/my-orders">Your Orders</a>
          <a href="/contact">Contact</a>
        </nav>
      )}
      {menuOpen && user && typeof document !== "undefined" && createPortal(
        <div className="account-drawer-layer">
          <button
            aria-label="Close account menu"
            className="account-drawer-backdrop"
            onClick={() => setMenuOpen(false)}
            type="button"
          />
          <aside aria-labelledby="account-drawer-title" aria-modal="true" className="account-drawer" role="dialog">
            <div className="account-drawer-header">
              <div>
                <strong id="account-drawer-title">Mekala.Store</strong>
                <span>SHEEP &amp; GOAT BUTCHER</span>
              </div>
              <button aria-label="Close account menu" className="account-drawer-close" onClick={() => setMenuOpen(false)} type="button">×</button>
            </div>

            <div className="account-drawer-scroll">
              <div className="account-member">
                <span className="account-member-avatar">{accountInitial}</span>
                <div>
                  <strong>{accountName}</strong>
                  {accountContact && <span>{accountContact}</span>}
                </div>
              </div>

              <a className="account-rewards" href="/rewards" onClick={() => setMenuOpen(false)}>
                <span>YOUR REWARDS</span>
                <strong>
                  {rewardLoading
                    ? "Checking rewards…"
                    : rewardsLeft === null
                      ? "Verify your phone to see rewards"
                      : `${rewardsLeft} reward${rewardsLeft === 1 ? "" : "s"} left`}
                </strong>
                <small aria-live="polite">
                  {rewardError || (rewardProgress?.nextDiscountPercent
                    ? `${rewardProgress.nextDiscountPercent}% off your next order`
                    : rewardProgress?.verifiedPhone
                      ? "All phone rewards are completed"
                      : "Rewards use your verified phone number")}
                </small>
              </a>

              <div className="account-store-wrap">
                <div className="account-store-card">
                  <AccountIcon name="location" />
                  <div>
                    <strong>{location || `Select your ${fulfillment.toLowerCase()} location`}</strong>
                    <span>{location ? `Current ${fulfillment.toLowerCase()} location` : `Choose a ${fulfillment.toLowerCase()} location`}</span>
                  </div>
                  <button onClick={openLocationPicker} type="button">Change</button>
                </div>
                {locationState.error && <p className="location-storage-error" role="status">{locationState.error}</p>}
              </div>

              <nav aria-label="Account navigation" className="account-drawer-nav">
                {isAdminUser && (
                  <a className="account-menu-item is-featured" href="/admin" onClick={() => setMenuOpen(false)}>
                    <span className="account-menu-icon"><AccountIcon name="shop" /></span>
                    <span>Admin Dashboard</span>
                  </a>
                )}
                {accountItems.map((item) => item.href ? (
                  <a
                    aria-current={currentPathname === item.href ? "page" : undefined}
                    className={item.featured || currentPathname === item.href ? "account-menu-item is-featured" : "account-menu-item"}
                    href={item.href}
                    key={item.label}
                    onClick={() => setMenuOpen(false)}
                  >
                    <span className="account-menu-icon"><AccountIcon name={item.icon} /></span>
                    <span>{item.label}</span>
                  </a>
                ) : (
                  <button className="account-menu-item account-menu-disabled" disabled key={item.label} type="button">
                    <span className="account-menu-icon"><AccountIcon name={item.icon} /></span>
                    <span>{item.label}</span>
                    <small>Coming soon</small>
                  </button>
                ))}
              </nav>

              <div className="account-language">
                <span>LANGUAGE</span>
                <div><strong>English</strong><small>More languages coming soon</small></div>
              </div>
            </div>

            <div className="account-drawer-footer">
              {signOutError && <p className="account-signout-error" role="alert">{signOutError}</p>}
              <button className="account-signout" onClick={handleSignOut} type="button">
                <svg aria-hidden="true" viewBox="0 0 24 24"><path d="M10 17l5-5-5-5m5 5H3" /><path d="M12 3h7a2 2 0 0 1 2 2v14a2 2 0 0 1-2 2h-7" /></svg>
                Log out
              </button>
            </div>
          </aside>
        </div>,
        document.body,
      )}
    </header>
  );
}
