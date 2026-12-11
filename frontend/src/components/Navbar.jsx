import { useEffect, useState } from "react";
import { createPortal } from "react-dom";
import SearchBar from "./SearchBar.jsx";
import OpenStreetMapPicker from "./OpenStreetMapPicker.jsx";
import { useAuth } from "../hooks/useAuth.js";
import { getPersonalDiscounts, getRewardProgress } from "../services/orderService.js";
import { enableOrderNotifications } from "../services/notificationService.js";
import { lookupIndianPinCode } from "../services/pinCodeService.js";
import { formatPrice } from "../utils/formatPrice.js";
import "../styles/Navbar.css";

const locationStorageKey = "mekala-location-selection-v1";
const notificationDismissedStorageKey = "mekala-offers-notification-dismissed-v1";
const pickupLocation = "Opposite Yellamma Temple, Indiramma Colony, Siddipet, Telangana";
const defaultDeliveryAddress = "8-3-194/3, Parupalli Veedhi Rd, Azampura, Naseer Nagar, Siddipet, Telangana 502103, India";
const defaultLocationSettings = {
  fulfillment: "Delivery",
  locations: { Pickup: pickupLocation, Delivery: defaultDeliveryAddress },
  confirmed: { Pickup: true, Delivery: false },
};

function isFullDeliveryAddress(address) {
  const parts = String(address || "").split(",").map((part) => part.trim()).filter(Boolean);
  return parts.length >= 4 && /(?:^|\D)\d{6}(?:\D|$)/.test(address);
}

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
          Delivery: typeof data.locations?.Delivery === "string" && data.locations.Delivery.trim()
            ? data.locations.Delivery
            : defaultDeliveryAddress,
        },
        confirmed: {
          Pickup: data.confirmed?.Pickup !== false,
          Delivery: data.confirmed?.Delivery === true
            && isFullDeliveryAddress(data.locations?.Delivery),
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
  const [notificationOpen, setNotificationOpen] = useState(false);
  const [pinLookup, setPinLookup] = useState(null);
  const [selectedPostOffice, setSelectedPostOffice] = useState("0");
  const [pinLookupError, setPinLookupError] = useState("");
  const [pinLookupLoading, setPinLookupLoading] = useState(false);
  const [signOutError, setSignOutError] = useState("");
  const [rewardProgress, setRewardProgress] = useState(null);
  const [rewardLoading, setRewardLoading] = useState(false);
  const [rewardError, setRewardError] = useState("");
  const [notificationBusy, setNotificationBusy] = useState(false);
  const [notificationMessage, setNotificationMessage] = useState("");
  const [personalOffers, setPersonalOffers] = useState([]);

  useEffect(() => {
    let active = true;
    if (!user) {
      setRewardProgress(null);
      setRewardLoading(false);
      setRewardError("");
      setPersonalOffers([]);
      return () => { active = false; };
    }

    setRewardLoading(true);
    setRewardError("");
    getRewardProgress(user)
      .then((progress) => { if (active) setRewardProgress(progress); })
      .catch((error) => { if (active) setRewardError(error?.message || "Could not load rewards."); })
      .finally(() => { if (active) setRewardLoading(false); });
    getPersonalDiscounts(user)
      .then((offers) => { if (active) setPersonalOffers(offers.filter((offer) => offer.status === "available")); })
      .catch(() => { if (active) setPersonalOffers([]); });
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
  const notificationCount = personalOffers.length
    + (rewardProgress?.nextDiscountPercent ? 1 : 0);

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
    setLocationOpen(!locationState.settings.confirmed[option]);
    setSearchOpen(false);
    setMenuOpen(false);
    setPinLookup(null);
    setPinLookupError("");
  }

  function toggleMenu() {
    setMenuOpen((open) => !open);
    setSearchOpen(false);
    setLocationOpen(false);
    if (notificationOpen) dismissNotifications();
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

    if (fulfillment === "Delivery" && !isFullDeliveryAddress(locationToSave)) {
      if (pinLookup?.pin === selectedLocation) {
        setLocationDraft(`${locationToSave}, `);
        setPinLookup(null);
      }
      setPinLookupError("Please add your house or flat number, street, area, city, state, and 6-digit PIN code before confirming delivery.");
      return;
    }

    persistLocationSettings({
      ...locationState.settings,
      locations: { ...locations, [fulfillment]: locationToSave },
      confirmed: { ...locationState.settings.confirmed, [fulfillment]: true },
    });
    setLocationDraft(locationToSave);
    setLocationOpen(false);
  }

  function toggleAccountMenu() {
    setMenuOpen((open) => !open);
    setSearchOpen(false);
    setLocationOpen(false);
    if (notificationOpen) dismissNotifications();
    setPinLookup(null);
    setPinLookupError("");
  }

  function toggleNotifications() {
    setNotificationOpen((open) => {
      if (open) {
        try {
          window.localStorage.setItem(notificationDismissedStorageKey, "true");
        } catch {
          // Notification dismissal remains effective for this page session.
        }
        return false;
      }
      return true;
    });
  }

  function dismissNotifications() {
    setNotificationOpen(false);
    try {
      window.localStorage.setItem(notificationDismissedStorageKey, "true");
    } catch {
      // Notification dismissal remains effective for this page session.
    }
  }

  async function handleEnableNotifications() {
    if (!user) {
      window.location.assign("/login");
      return;
    }
    setNotificationBusy(true);
    setNotificationMessage("");
    try {
      await enableOrderNotifications(user);
      setNotificationMessage("Special offers & order alerts enabled");
    } catch (error) {
      setNotificationMessage(error?.message || "Could not enable notifications.");
    } finally {
      setNotificationBusy(false);
    }
  }

  function openLocationPicker() {
    setLocationDraft(location);
    setLocationOpen((open) => !open);
    setSearchOpen(false);
    setMenuOpen(false);
    if (notificationOpen) dismissNotifications();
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
            title={location || `Select ${fulfillment.toLowerCase()} location`}
            type="button"
          >
            <svg viewBox="0 0 24 24" aria-hidden="true"><path d="M19 10c0 5-7 11-7 11S5 15 5 10a7 7 0 1 1 14 0Z" /><circle cx="12" cy="10" r="2.2" /></svg>
            <span className="location-copy">
              <span className="location-address">{location || `Select ${fulfillment.toLowerCase()} location`}</span>
            </span>
            <svg className="location-chevron" viewBox="0 0 16 16" aria-hidden="true">
              <path d="m4 6 4 4 4-4" />
            </svg>
          </button>
          {locationOpen && (
            <form aria-labelledby="location-picker-title" className="location-popover" id="location-picker" onSubmit={chooseLocation}>
              <div className="location-popover-heading">
                <h2 id="location-picker-title">Choose {fulfillment.toLowerCase()} location</h2>
                <p>{fulfillment === "Delivery" ? "Confirm your full home-delivery address or enter a 6-digit PIN code." : "Enter the area or branch you’d like to pick up from."}</p>
              </div>
              {fulfillment === "Delivery" && (
                <OpenStreetMapPicker onAddressChange={setLocationDraft} />
              )}
              <label htmlFor="order-location">{fulfillment === "Delivery" ? "Full delivery address or PIN code" : "Pickup area or branch"}</label>
              {fulfillment === "Delivery" ? (
                <textarea
                  autoComplete="street-address"
                  disabled={pinLookupLoading}
                  id="order-location"
                  maxLength="500"
                  name="location"
                  onChange={(event) => {
                    setLocationDraft(event.target.value);
                    setPinLookup(null);
                    setPinLookupError("");
                  }}
                  placeholder="House/flat, street, area, city, state and 6-digit PIN"
                  required
                  rows="4"
                  value={locationDraft}
                />
              ) : (
                <input
                  autoComplete="off"
                  disabled={pinLookupLoading}
                  id="order-location"
                  maxLength="500"
                  name="location"
                  onChange={(event) => {
                    setLocationDraft(event.target.value);
                    setPinLookup(null);
                    setPinLookupError("");
                  }}
                  placeholder="Enter pickup area or branch"
                  required
                  value={locationDraft}
                />
              )}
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
                Enter a full address for home delivery, or an Indian 6-digit PIN to find postal areas. Store delivery availability isn’t verified.
              </p>
              <button className="location-apply" disabled={pinLookupLoading} type="submit">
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
        </nav>
        <div className="nav-actions">
          <div className="notification-wrap">
            <button
              aria-expanded={notificationOpen}
              aria-label={`Dismiss rewards and notifications, ${notificationCount} active benefit${notificationCount === 1 ? "" : "s"}`}
              className={`toolbar-icon notification-button${notificationOpen ? " is-open" : ""}`}
              onClick={toggleNotifications}
              title={notificationMessage || "Rewards and offers"}
              type="button"
            >
              <svg viewBox="0 0 24 24" aria-hidden="true">
                <path d="M18 8a6 6 0 0 0-12 0c0 7-3 7-3 9h18c0-2-3-2-3-9Z" />
                <path d="M10 21h4" />
              </svg>
              {notificationCount > 0 && (
                <span className="notification-count" aria-hidden="true">
                  {notificationCount > 99 ? "99+" : notificationCount}
                </span>
              )}
            </button>
          </div>
          <button
            aria-expanded={searchOpen}
            aria-label="Search products"
            className={`toolbar-icon search-trigger${searchOpen ? " is-open" : ""}`}
            onClick={() => { setSearchOpen((open) => !open); if (notificationOpen) dismissNotifications(); setMenuOpen(false); setLocationOpen(false); }}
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
            {cartCount > 0 && <span className="bag-count-badge" aria-hidden="true">{cartCount > 99 ? "99+" : cartCount}</span>}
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
      {notificationOpen && (
        <div className="notification-message-box" role="dialog" aria-label="Rewards and offers">
          <div className="notification-popover-heading">
            <div>
              <span>YOUR BENEFITS</span>
              <h2>Rewards &amp; offers</h2>
            </div>
            <button type="button" aria-label="Close notifications" onClick={dismissNotifications}>×</button>
          </div>
          {rewardProgress ? (
            <a className="notification-reward-card" href="/rewards" onClick={dismissNotifications}>
              <span>ACCOUNT REWARD</span>
              <strong>{rewardProgress.nextDiscountPercent ? `${rewardProgress.nextDiscountPercent}% off` : "Rewards complete"}</strong>
              <small>{rewardProgress.nextDiscountPercent ? "Available on your next eligible order" : "View your reward history"}</small>
            </a>
          ) : (
            <a className="notification-reward-card" href={user ? "/rewards" : "/login"} onClick={dismissNotifications}>
              <span>ACCOUNT REWARD</span>
              <strong>{user ? "Checking rewards…" : "Sign in for rewards"}</strong>
              <small>Earn up to 30% on your first order</small>
            </a>
          )}
          {personalOffers.length > 0 ? personalOffers.map((offer) => {
            const value = offer.discountType === "fixed"
              ? `${formatPrice(offer.discountValue)} off`
              : `${offer.discountValue}% off`;
            return (
              <a className="notification-personal-card" href="/my-offers" key={offer.discountId || offer.id} onClick={dismissNotifications}>
                <span>PERSONAL OFFER</span>
                <strong>{offer.title || "Exclusive customer offer"}</strong>
                <b>{value}</b>
              </a>
            );
          }) : (
            <a className="notification-personal-card is-empty" href="/my-offers" onClick={dismissNotifications}>
              <span>PERSONAL OFFER</span>
              <strong>No active personal offer</strong>
              <small>Offers are added based on your order history</small>
            </a>
          )}
          <button className="notification-enable" disabled={notificationBusy} onClick={handleEnableNotifications} type="button">
            {notificationBusy
              ? "Allowing alerts…"
              : notificationMessage
                ? notificationMessage
                : user
                  ? "Allow special offer alerts"
                  : "Sign in & allow offers"}
          </button>
        </div>
      )}
      {searchOpen && <div className="toolbar-popover search-popover"><SearchBar /></div>}
      {menuOpen && !user && (
        <nav aria-label="Store menu" className="toolbar-popover menu-popover">
          <a href="/">Home</a>
          <a href="/products">Shop all cuts</a>
          <a href="/products?category=Goat">Goat</a>
          <a href="/products?category=Sheep">Sheep</a>
          <a href="/products?category=Mutton">Mutton</a>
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
