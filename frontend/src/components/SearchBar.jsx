import { useState } from "react";

export default function SearchBar({ compact = false }) {
  const [query, setQuery] = useState(() => new URLSearchParams(window.location.search).get("q") || "");

  function search(event) {
    event.preventDefault();
    const nextQuery = new FormData(event.currentTarget).get("q")?.toString().trim();
    window.location.href = nextQuery ? `/products?q=${encodeURIComponent(nextQuery)}` : "/products";
  }

  function clearSearch() {
    setQuery("");
  }

  return (
    <form className={compact ? "search-form is-compact" : "search-form"} onSubmit={search} role="search">
      {!compact && <label className="sr-only" htmlFor="product-search">Search products</label>}
      <svg className="search-form-icon" viewBox="0 0 24 24" aria-hidden="true">
        <circle cx="10.8" cy="10.8" r="6.8" />
        <path d="m16 16 4 4" />
      </svg>
      <input
        id={compact ? undefined : "product-search"}
        name="q"
        type="search"
        value={query}
        onChange={(event) => setQuery(event.target.value)}
        placeholder={compact ? "Search cuts..." : "Search goat curry, chops, mince..."}
        autoComplete="off"
      />
      {query && (
        <button className="search-clear" type="button" onClick={clearSearch} aria-label="Clear search">
          <svg viewBox="0 0 24 24" aria-hidden="true"><path d="m7 7 10 10M17 7 7 17" /></svg>
        </button>
      )}
      <button className="search-submit" type="submit" aria-label="Submit search">
        <span>Search</span>
        <svg viewBox="0 0 24 24" aria-hidden="true"><circle cx="10.8" cy="10.8" r="6.8" /><path d="m16 16 4 4" /></svg>
      </button>
    </form>
  );
}
