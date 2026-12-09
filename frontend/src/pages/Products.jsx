import { useEffect, useMemo, useState } from "react";
import ProductCard from "../components/ProductCard.jsx";
import Sidebar from "../components/Sidebar.jsx";
import SearchBar from "../components/SearchBar.jsx";
import { useCart } from "../hooks/useCart.js";
import { useProducts } from "../hooks/useProducts.js";
import { defaultCategories, getProductCategories } from "../services/productService.js";
import { applySeo, buildBreadcrumbJsonLd, getSiteUrl } from "../utils/seo.js";

export default function Products() {
  const params = new URLSearchParams(window.location.search);
  const query = params.get("q") || "";
  const categoryPath = window.location.pathname.startsWith("/category/")
    ? decodeURIComponent(window.location.pathname.split("/").pop() || "")
    : "";
  const initialCategory = params.get("category") || categoryPath || "All cuts";
  const [category, setCategory] = useState(initialCategory);
  const [categories, setCategories] = useState(defaultCategories);
  const [categoryError, setCategoryError] = useState("");
  const [sort, setSort] = useState("featured");
  const { addToCart, cartReady } = useCart();
  const { products, error } = useProducts();
  useEffect(() => {
    let active = true;
    getProductCategories()
      .then((result) => { if (active) setCategories(result); })
      .catch((loadError) => { if (active) setCategoryError(loadError?.message || "Could not load store categories."); });
    return () => { active = false; };
  }, []);
  const filteredProducts = useMemo(() => products.filter((product) => {
    const matchesVisibleCategory = categories.includes(product.category);
    const matchesCategory = category === "All cuts"
      ? matchesVisibleCategory
      : product.category === category && matchesVisibleCategory;
    const matchesQuery = `${product.name} ${product.category}`.toLowerCase().includes(query.toLowerCase());
    return matchesCategory && matchesQuery;
  }).sort((a, b) => {
    if (sort === "price-low") return a.price - b.price;
    if (sort === "price-high") return b.price - a.price;
    if (sort === "newest") return String(b.id).localeCompare(String(a.id));
    return 0;
  }), [category, categories, query, sort, products]);

  useEffect(() => {
    const siteUrl = getSiteUrl();
    const isCategory = category !== "All cuts";
    const path = isCategory ? `/category/${encodeURIComponent(category)}` : "/products";
    const title = isCategory
      ? `Fresh ${category} Cuts | Mekala.Store`
      : "Shop Goat, Sheep & Mutton Cuts | Mekala.Store";
    const description = isCategory
      ? `Browse fresh ${category.toLowerCase()} cuts from Mekala.Store with transparent weights and pricing.`
      : "Browse fresh goat, sheep, and mutton cuts from Mekala.Store with transparent weights and pricing.";

    applySeo({
      title,
      description,
      path,
      jsonLd: [
        buildBreadcrumbJsonLd([
          { name: "Home", path: "/" },
          { name: "Shop", path: "/products" },
          ...(isCategory ? [{ name: category, path }] : []),
        ], siteUrl),
        {
          "@context": "https://schema.org",
          "@type": "CollectionPage",
          name: title,
          description,
          url: `${siteUrl}${path}`,
          mainEntity: {
            "@type": "ItemList",
            numberOfItems: filteredProducts.length,
            itemListElement: filteredProducts.slice(0, 12).map((item, index) => ({
              "@type": "ListItem",
              position: index + 1,
              url: `${siteUrl}/product/${encodeURIComponent(item.name.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/(^-|-$)/g, ""))}`,
              name: item.name,
            })),
          },
        },
      ],
    });
  }, [category, filteredProducts]);

  return (
    <section className="content-page">
      <nav aria-label="Breadcrumb" className="breadcrumbs">
        <a href="/">Home</a>
        <span aria-hidden="true">/</span>
        {category === "All cuts" ? (
          <span aria-current="page">Shop</span>
        ) : (
          <>
            <a href="/products">Shop</a>
            <span aria-hidden="true">/</span>
            <span aria-current="page">{category}</span>
          </>
        )}
      </nav>
      <div className="page-heading">
        <div><p className="eyebrow">MEKALA SHEEP &amp; GOAT BUTCHER</p><h1>{category === "All cuts" ? "Shop the butcher counter" : `${category} cuts`}</h1></div>
        <SearchBar />
      </div>
      {error && <p className="catalog-load-error" role="alert">The product catalog could not be refreshed: {error}</p>}
      {categoryError && <p className="catalog-load-error" role="alert">Store categories could not be refreshed: {categoryError}</p>}
      <div className="catalog-layout">
        <Sidebar categories={categories} selected={category} onSelect={setCategory} />
        <div>
          <div className="shop-toolbar">
            <p>{filteredProducts.length} {filteredProducts.length === 1 ? "cut" : "cuts"}</p>
            <label>Sort by
              <select value={sort} onChange={(event) => setSort(event.target.value)}>
                <option value="featured">Featured</option>
                <option value="newest">Newest</option>
                <option value="price-low">Price low to high</option>
                <option value="price-high">Price high to low</option>
              </select>
            </label>
          </div>
          <div className="product-grid">
            {filteredProducts.map((product) => <ProductCard disabled={!cartReady} key={product.id} product={product} onAdd={addToCart} />)}
            {filteredProducts.length === 0 && <p className="empty-note">No cuts found. Try a different search or category.</p>}
          </div>
        </div>
      </div>
    </section>
  );
}
