const FALLBACK_SITE_URL = "https://mekala-store.appwrite.network";

export function getSiteUrl() {
  const configured = (import.meta?.env?.VITE_SITE_URL || "").trim().replace(/\/+$/, "");
  if (configured) return configured;
  if (typeof window !== "undefined" && window.location?.origin) {
    return window.location.origin.replace(/\/+$/, "");
  }
  return FALLBACK_SITE_URL;
}

export const SITE_URL = getSiteUrl();

export const DEFAULT_META = {
  title: "Mekala.Store | Fresh Sheep & Goat Cuts in Siddipet",
  description: "Order fresh, halal-certified goat, sheep, and mutton cuts from Mekala.Store in Siddipet with honest counter weights, counter pickup, and home delivery.",
};

export function getStoreLocalBusinessJsonLd(siteUrl = getSiteUrl()) {
  return {
    "@context": "https://schema.org",
    "@graph": [
      {
        "@type": "Store",
        "@id": `${siteUrl}/#store`,
        name: "Mekala.Store",
        description: DEFAULT_META.description,
        url: siteUrl,
        logo: `${siteUrl}/mekala-logo.png`,
        image: `${siteUrl}/mekala-logo.png`,
        telephone: "+91-7799272575",
        email: "srikanthmekala500@gmail.com",
        priceRange: "₹₹",
        address: {
          "@type": "PostalAddress",
          streetAddress: "Opposite Yellamma Temple, Indiramma Colony",
          addressLocality: "Siddipet",
          addressRegion: "Telangana",
          addressCountry: "IN",
        },
        sameAs: ["https://www.instagram.com/"],
      },
      {
        "@type": "WebSite",
        "@id": `${siteUrl}/#website`,
        url: siteUrl,
        name: "Mekala.Store",
        potentialAction: {
          "@type": "SearchAction",
          target: `${siteUrl}/products?q={search_term_string}`,
          "query-input": "required name=search_term_string",
        },
      },
    ],
  };
}

export function buildBreadcrumbJsonLd(items, siteUrl = getSiteUrl()) {
  return {
    "@context": "https://schema.org",
    "@type": "BreadcrumbList",
    itemListElement: items.map((item, index) => ({
      "@type": "ListItem",
      position: index + 1,
      name: item.name,
      item: item.path.startsWith("http") ? item.path : `${siteUrl}${item.path}`,
    })),
  };
}

function setMeta(selector, attribute, value) {
  let element = document.head.querySelector(selector);
  if (!element) {
    element = document.createElement("meta");
    const [nameKey, nameValue] = selector.includes('property="')
      ? ["property", selector.match(/property="([^"]+)"/)?.[1]]
      : ["name", selector.match(/name="([^"]+)"/)?.[1]];
    if (nameKey && nameValue) element.setAttribute(nameKey, nameValue);
    document.head.appendChild(element);
  }
  element.setAttribute(attribute, value);
}

function setLink(rel, href) {
  let element = document.head.querySelector(`link[rel="${rel}"]`);
  if (!element) {
    element = document.createElement("link");
    element.setAttribute("rel", rel);
    document.head.appendChild(element);
  }
  element.setAttribute("href", href);
}

export function applySeo({
  title = DEFAULT_META.title,
  description = DEFAULT_META.description,
  path = typeof window !== "undefined" ? window.location.pathname : "/",
  image,
  type = "website",
  noindex = false,
  jsonLd,
} = {}) {
  const siteUrl = getSiteUrl();
  const normalizedPath = path === "/" ? "/" : `/${path.replace(/^\/+|\/+$/g, "")}`;
  const canonical = `${siteUrl}${normalizedPath}`;
  const resolvedImage = image || `${siteUrl}/mekala-logo.png`;

  document.title = title;
  setMeta('meta[name="description"]', "content", description);
  setMeta('meta[name="robots"]', "content", noindex ? "noindex,nofollow" : "index,follow,max-image-preview:large");
  setMeta('meta[property="og:site_name"]', "content", "Mekala.Store");
  setMeta('meta[property="og:locale"]', "content", "en_IN");
  setMeta('meta[property="og:title"]', "content", title);
  setMeta('meta[property="og:description"]', "content", description);
  setMeta('meta[property="og:image"]', "content", resolvedImage);
  setMeta('meta[property="og:url"]', "content", canonical);
  setMeta('meta[property="og:type"]', "content", type);
  setMeta('meta[name="twitter:card"]', "content", "summary_large_image");
  setMeta('meta[name="twitter:title"]', "content", title);
  setMeta('meta[name="twitter:description"]', "content", description);
  setMeta('meta[name="twitter:image"]', "content", resolvedImage);
  setLink("canonical", canonical);

  let structuredData = document.head.querySelector("script[data-mekala-jsonld]");
  if (!structuredData) {
    structuredData = document.createElement("script");
    structuredData.type = "application/ld+json";
    structuredData.setAttribute("data-mekala-jsonld", "");
    document.head.appendChild(structuredData);
  }
  structuredData.textContent = JSON.stringify(jsonLd || getStoreLocalBusinessJsonLd(siteUrl));
}
