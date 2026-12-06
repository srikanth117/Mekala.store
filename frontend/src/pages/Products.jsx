import { useMemo, useState } from "react";
import ProductCard from "../components/ProductCard.jsx";
import Sidebar from "../components/Sidebar.jsx";
import SearchBar from "../components/SearchBar.jsx";
import { useCart } from "../hooks/useCart.js";
import { useProducts } from "../hooks/useProducts.js";

export default function Products() {
  const params = new URLSearchParams(window.location.search);
  const query = params.get("q") || "";
  const categoryPath = window.location.pathname.startsWith("/category/")
    ? decodeURIComponent(window.location.pathname.split("/").pop() || "")
    : "";
  const initialCategory = params.get("category") || categoryPath || "All cuts";
  const [category, setCategory] = useState(initialCategory);
  const [sort, setSort] = useState("featured");
  const { addToCart, cartReady } = useCart();
  const { products, error } = useProducts();
  const filteredProducts = useMemo(() => products.filter((product) => {
    const matchesCategory = category === "All cuts" || product.category === category;
    const matchesQuery = `${product.name} ${product.category}`.toLowerCase().includes(query.toLowerCase());
    return matchesCategory && matchesQuery;
  }).sort((a, b) => {
    if (sort === "price-low") return a.price - b.price;
    if (sort === "price-high") return b.price - a.price;
    if (sort === "newest") return String(b.id).localeCompare(String(a.id));
    return 0;
  }), [category, query, sort, products]);

  return (
    <section className="content-page">
      <div className="page-heading">
        <div><p className="eyebrow">MEKALA SHEEP &amp; GOAT BUTCHER</p><h1>{category === "All cuts" ? "Shop the butcher counter" : `${category} cuts`}</h1></div>
        <SearchBar />
      </div>
      {error && <p className="catalog-load-error" role="alert">The product catalog could not be refreshed: {error}</p>}
      <div className="catalog-layout">
        <Sidebar selected={category} onSelect={setCategory} />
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
