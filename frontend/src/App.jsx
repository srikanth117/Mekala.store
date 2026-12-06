import { useEffect } from "react";
import MainLayout from "./layouts/MainLayout.jsx";
import { AdminAuthProvider } from "./context/AdminAuthContext.jsx";
import { AuthProvider } from "./context/AuthContext.jsx";
import { CartProvider } from "./context/CartContext.jsx";
import About from "./pages/About.jsx";
import AdminDashboard from "./pages/AdminDashboard.jsx";
import AdminRegister from "./pages/AdminRegister.jsx";
import Cart from "./pages/Cart.jsx";
import Checkout from "./pages/Checkout.jsx";
import Contact from "./pages/Contact.jsx";
import Home from "./pages/Home.jsx";
import Login from "./pages/Login.jsx";
import MyAddresses from "./pages/MyAddresses.jsx";
import MyOffers from "./pages/MyOffers.jsx";
import MyOrders from "./pages/MyOrders.jsx";
import MyProfile from "./pages/MyProfile.jsx";
import OrderTracking from "./pages/OrderTracking.jsx";
import Payments from "./pages/Payments.jsx";
import ProductDetails from "./pages/ProductDetails.jsx";
import Products from "./pages/Products.jsx";
import Register from "./pages/Register.jsx";
import Rewards from "./pages/Rewards.jsx";
import { applySeo } from "./utils/seo.js";

const pages = {
  "/": Home,
  "/products": Products,
  "/product": ProductDetails,
  "/cart": Cart,
  "/checkout": Checkout,
  "/login": Login,
  "/register": Register,
  "/my-profile": MyProfile,
  "/my-addresses": MyAddresses,
  "/rewards": Rewards,
  "/my-orders": MyOrders,
  "/payments": Payments,
  "/my-offers": MyOffers,
  "/order-tracking": OrderTracking,
  "/about": About,
  "/contact": Contact,
};

export default function App() {
  let pathname = window.location.pathname;
  const privateRoutes = pathname.startsWith("/admin")
    || ["/login", "/register", "/cart", "/checkout", "/my-profile", "/my-addresses", "/my-orders", "/payments", "/my-offers", "/order-tracking"].includes(pathname);
  const managesOwnSeo = pathname === "/products"
    || pathname === "/shop"
    || pathname.startsWith("/category/")
    || pathname.startsWith("/product");

  useEffect(() => {
    if (managesOwnSeo) return;
    const pageMeta = {
      "/": ["Mekala.Store | Fresh Sheep & Goat Cuts in Siddipet", "Order fresh, halal-certified goat, sheep, and mutton cuts from Mekala.Store in Siddipet with honest counter weights, counter pickup, and home delivery."],
      "/rewards": ["Loyalty Rewards | Mekala.Store", "Earn 30%, 20%, and 10% off on your first three completed orders at Mekala.Store."],
      "/about": ["About Mekala.Store | Siddipet Sheep & Goat Butcher", "Learn how Mekala.Store prepares fresh goat, sheep, and mutton cuts with honest weights in Siddipet."],
      "/contact": ["Contact Mekala.Store | Siddipet Butcher Counter", "Reach Mekala.Store by phone, WhatsApp, or email for order help, custom cuts, and daily bookings."],
      "/cart": ["Your Basket | Mekala.Store", "Review your Mekala.Store basket."],
      "/checkout": ["Checkout | Mekala.Store", "Complete your Mekala.Store order."],
      "/admin": ["Admin Dashboard | Mekala.Store", "Mekala.Store store management workspace."],
    };
    const currentMeta = pageMeta[pathname] || (pathname.startsWith("/admin") ? pageMeta["/admin"] : undefined);
    applySeo({
      title: currentMeta?.[0],
      description: currentMeta?.[1],
      path: pathname,
      noindex: privateRoutes,
    });
  }, [managesOwnSeo, pathname, privateRoutes]);

  if (pathname === "/admin/register") {
    return <AdminRegister />;
  }

  if (pathname.startsWith("/admin")) {
    return <AdminAuthProvider><AdminDashboard /></AdminAuthProvider>;
  }

  const aliasPages = {
    "/shop": Products,
  };
  if (pathname.startsWith("/category/")) aliasPages[pathname] = Products;
  if (pathname.startsWith("/product/")) {
    const slug = decodeURIComponent(pathname.split("/").filter(Boolean).pop() || "");
    const productParam = new URLSearchParams(window.location.search);
    if (!productParam.has("id")) productParam.set("id", slug);
    window.history.replaceState({}, "", `/product?${productParam.toString()}`);
    pathname = "/product";
  }
  const knownPath = pages[pathname] || aliasPages[pathname];
  if (!knownPath) {
    return (
      <AuthProvider>
        <CartProvider>
          <MainLayout>
            <section className="content-page narrow-page" aria-labelledby="not-found-title">
              <p className="eyebrow">404 · PAGE NOT FOUND</p>
              <h1 id="not-found-title">This page could not be found.</h1>
              <p className="muted-copy">The link may have changed. Return to the shop or Mekala.Store homepage.</p>
              <div className="hero-actions"><a className="button button-primary" href="/products">Browse cuts</a><a className="text-link" href="/">Go home</a></div>
            </section>
          </MainLayout>
        </CartProvider>
      </AuthProvider>
    );
  }
  const Page = knownPath;

  return (
    <AuthProvider>
      <CartProvider>
        <MainLayout>
          <Page />
        </MainLayout>
      </CartProvider>
    </AuthProvider>
  );
}
