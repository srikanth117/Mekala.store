export const SITE_URL = "https://mekala.store";
export const DEFAULT_META = {
  title: "Mekala.Store | Fresh Sheep & Goat Cuts",
  description: "Shop fresh, carefully prepared goat and sheep cuts from Mekala.Store with transparent weights and easy checkout.",
};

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
  path = window.location.pathname,
  image = `${SITE_URL}/mekala-logo.png`,
  noindex = false,
  jsonLd,
} = {}) {
  const canonical = `${SITE_URL}${path === "/" ? "/" : path.replace(/\/$/, "")}`;
  document.title = title;
  setMeta('meta[name="description"]', "content", description);
  setMeta('meta[name="robots"]', "content", noindex ? "noindex,nofollow" : "index,follow,max-image-preview:large");
  setMeta('meta[property="og:title"]', "content", title);
  setMeta('meta[property="og:description"]', "content", description);
  setMeta('meta[property="og:image"]', "content", image);
  setMeta('meta[property="og:url"]', "content", canonical);
  setMeta('meta[property="og:type"]', "content", "website");
  setMeta('meta[name="twitter:card"]', "content", "summary_large_image");
  setMeta('meta[name="twitter:title"]', "content", title);
  setMeta('meta[name="twitter:description"]', "content", description);
  setMeta('meta[name="twitter:image"]', "content", image);
  setLink("canonical", canonical);

  let structuredData = document.head.querySelector('script[data-mekala-jsonld]');
  if (!structuredData) {
    structuredData = document.createElement("script");
    structuredData.type = "application/ld+json";
    structuredData.setAttribute("data-mekala-jsonld", "");
    document.head.appendChild(structuredData);
  }
  structuredData.textContent = JSON.stringify(jsonLd || {
    "@context": "https://schema.org",
    "@type": "Organization",
    name: "Mekala.Store",
    url: SITE_URL,
    logo: `${SITE_URL}/mekala-logo.png`,
  });
}
