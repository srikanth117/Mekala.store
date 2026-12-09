import defaultProducts from "../data/catalog.json";
import {
  COLLECTIONS,
  Query,
  appwriteConfig,
  appwriteConfigured,
  executeStoreFunction,
  getAppwriteTablesDB,
} from "./appwrite.js";

export const products = defaultProducts;
export const defaultCategories = ["Goat", "Sheep", "Mutton"];
let catalog = defaultProducts;

export async function getProductCategories() {
  if (!appwriteConfigured) return defaultCategories;
  const result = await executeStoreFunction("/storeCategories");
  return Array.isArray(result?.categories) ? result.categories : [];
}

export async function getProducts() {
  const productsById = new Map(defaultProducts.map((product) => [product.id, product]));

  function applyOverride(id, override) {
    if (!override || typeof override !== "object") return;
    if (override.deleted === true) {
      productsById.delete(id);
      return;
    }
    const base = productsById.get(id) || {};
    const merged = {
      ...base,
      id,
      name: override.name || base.name || "",
      category: override.category || base.category || "Goat",
      weight: override.weight || base.weight || "",
      price: Number(override.price ?? base.price ?? 0),
      description: override.description || base.description || "",
      image: override.image || base.image || "",
    };
    if (override.originalPrice) merged.originalPrice = Number(override.originalPrice);
    else delete merged.originalPrice;
    if (override.badge) merged.badge = override.badge;
    else delete merged.badge;
    productsById.set(id, merged);
  }

  if (appwriteConfigured) {
    const response = await getAppwriteTablesDB().listRows({
      databaseId: appwriteConfig.databaseId,
      tableId: COLLECTIONS.catalogProducts,
      queries: [Query.limit(100)],
    });
    response.rows.forEach((row) => applyOverride(row.productId || row.$id, row));
  }
  catalog = [...productsById.values()];
  return catalog;
}

export function getProductCatalogErrorMessage(error) {
  if (error?.code === 404 && /table.*(could not be found|not found)/i.test(error?.message || "")) {
    return `The Appwrite table "${COLLECTIONS.catalogProducts}" is missing from database "${appwriteConfig.databaseId}". Run "npm run appwrite:setup" with APPWRITE_PROJECT_ID and APPWRITE_API_KEY for this project; built-in products are shown until it is provisioned.`;
  }
  if (error?.code === 401 || error?.code === 403 || /permission|unauthorized/i.test(error?.message || "")) {
    return "Appwrite permissions are blocking live catalog reads. The built-in catalog is shown; configure public read access for catalog_products to enable live updates.";
  }
  return error?.message || "Unable to refresh the product catalog. The built-in catalog is shown.";
}

export function getProductById(id) {
  return catalog.find((product) => product.id === id);
}
