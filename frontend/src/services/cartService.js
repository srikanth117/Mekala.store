import {
  COLLECTIONS,
  ID,
  Permission,
  Query,
  Role,
  appwriteConfig,
  getAppwriteTablesDB,
  subscribeChannels,
  tableRowsChannel,
} from "./appwrite.js";
import { getProductById } from "./productService.js";

const CART_SYNC_EVENT = "mekala-appwrite-cart-synced";

function getBaseProductId(cartItemId) {
  return String(cartItemId || "").split("__", 1)[0];
}

function parseCustomization(value) {
  if (value && typeof value === "object" && !Array.isArray(value)) return value;
  if (typeof value !== "string" || !value.trim()) return null;
  try {
    const parsed = JSON.parse(value);
    return parsed && typeof parsed === "object" && !Array.isArray(parsed) ? parsed : null;
  } catch {
    return null;
  }
}

function createCartItem(product, id, quantity, customizationValue) {
  const customization = parseCustomization(customizationValue);
  if (!customization || !Number.isSafeInteger(customization.weightGrams)
    || customization.weightGrams < 100 || customization.weightGrams > 10000) {
    return { ...product, id, quantity, baseProductId: product.id, customization: null };
  }
  const configuredProduct = buildCustomizedCartItem(product, customization);
  return { ...configuredProduct, id, quantity, baseProductId: product.id };
}

function buildCustomizedCartItem(product, customization) {
  const baseWeightMatch = /^(\d+(?:\.\d+)?)\s*(kg|g)$/i.exec(String(product.weight || "").trim());
  const baseWeight = baseWeightMatch
    ? Math.round(Number(baseWeightMatch[1]) * (baseWeightMatch[2].toLowerCase() === "kg" ? 1000 : 1))
    : 500;
  const weightGrams = customization.weightGrams;
  const trimming = Array.isArray(customization.trimming)
    ? customization.trimming.filter((choice) => typeof choice === "string").slice(0, 2)
    : [];
  const extraClean = customization.extraClean === true;
  const instructions = typeof customization.instructions === "string"
    ? customization.instructions.slice(0, 150)
    : "";
  const hasCustomization = weightGrams !== baseWeight || trimming.length > 0 || extraClean || instructions.trim();
  return {
    ...product,
    weight: weightGrams >= 1000
      ? `${Number((weightGrams / 1000).toFixed(2))} kg`
      : `${weightGrams} g`,
    price: Math.round(((product.price * weightGrams) / baseWeight) * 100) / 100,
    originalPrice: product.originalPrice
      ? Math.round(((product.originalPrice * weightGrams) / baseWeight) * 100) / 100
      : undefined,
    customization: hasCustomization
      ? { weightGrams, trimming, extraClean, instructions }
      : null,
  };
}

function notifyCartSynced(uid) {
  if (typeof window !== "undefined") {
    window.dispatchEvent(new CustomEvent(CART_SYNC_EVENT, { detail: uid }));
  }
}

function parseGuestMerges(raw) {
  if (raw && typeof raw === "object" && !Array.isArray(raw)) return { ...raw };
  if (typeof raw !== "string" || !raw.trim()) return {};
  try {
    const parsed = JSON.parse(raw);
    return parsed && typeof parsed === "object" && !Array.isArray(parsed) ? parsed : {};
  } catch {
    return {};
  }
}

function hydrateCartRows(rows = []) {
  return rows.flatMap((record) => {
    const product = getProductById(getBaseProductId(record.productId));
    if (!product || !Number.isSafeInteger(record?.quantity) || record.quantity < 1) return [];
    return [createCartItem(product, record.productId, record.quantity, record.customization)];
  });
}

async function listUserCartRows(uid) {
  if (!uid) throw new Error("Sign in before syncing your cart.");
  const response = await getAppwriteTablesDB().listRows({
    databaseId: appwriteConfig.databaseId,
    tableId: COLLECTIONS.carts,
    queries: [Query.equal("uid", uid), Query.limit(100)],
  });
  return response.rows;
}

async function findCartItemRow(uid, productId) {
  if (!uid) throw new Error("Sign in before syncing your cart.");
  if (!getProductById(getBaseProductId(productId))) throw new Error("This product is no longer available.");
  const response = await getAppwriteTablesDB().listRows({
    databaseId: appwriteConfig.databaseId,
    tableId: COLLECTIONS.carts,
    queries: [
      Query.equal("uid", uid),
      Query.equal("productId", productId),
      Query.limit(1),
    ],
  });
  return response.rows[0] || null;
}

export function serializeCart(items) {
  return items.reduce((cart, item) => {
    const productId = item.baseProductId || getBaseProductId(item.id);
    if (getProductById(productId) && Number.isSafeInteger(item.quantity) && item.quantity > 0) {
      cart[item.id] = { quantity: item.quantity, customization: item.customization || null };
    }
    return cart;
  }, {});
}

export function hydrateCart(data) {
  if (!data || typeof data !== "object" || Array.isArray(data)) return [];
  return Object.entries(data).flatMap(([id, record]) => {
    const product = getProductById(getBaseProductId(id));
    if (!product || !Number.isSafeInteger(record?.quantity) || record.quantity < 1) return [];
    return [createCartItem(product, id, record.quantity, record.customization)];
  });
}

export function observeUserCart(uid, onChange, onError) {
  let active = true;
  const refresh = async () => {
    try {
      const rows = await listUserCartRows(uid);
      if (active) onChange(hydrateCartRows(rows));
    } catch (error) {
      if (active && onError) onError(error);
    }
  };

  void refresh();

  const handleLocalSync = (event) => {
    if (active && event?.detail === uid) void refresh();
  };
  if (typeof window !== "undefined") {
    window.addEventListener(CART_SYNC_EVENT, handleLocalSync);
  }

  const stopRealtime = subscribeChannels(
    tableRowsChannel(COLLECTIONS.carts),
    (event) => {
      if (event?.payload?.uid === uid || !event?.payload?.uid) {
        void refresh();
      }
    },
    onError,
  );

  return () => {
    active = false;
    if (typeof window !== "undefined") {
      window.removeEventListener(CART_SYNC_EVENT, handleLocalSync);
    }
    stopRealtime();
  };
}

export async function mergeGuestCart(uid, guestCartId, guestItems) {
  const tablesDB = getAppwriteTablesDB();
  const cart = serializeCart(guestItems);
  const entries = Object.entries(cart);
  const now = new Date().toISOString();

  await Promise.all(entries.map(async ([productId, guestRecord]) => {
    const existing = await findCartItemRow(uid, productId);
    const mergedGuests = parseGuestMerges(existing?.guestMerges);
    if (mergedGuests[guestCartId]) return;

    const currentQuantity = Number.isSafeInteger(existing?.quantity) && existing.quantity > 0
      ? existing.quantity
      : 0;
    mergedGuests[guestCartId] = true;
    const payload = {
      uid,
      productId,
      quantity: currentQuantity + guestRecord.quantity,
      customization: guestRecord.customization ? JSON.stringify(guestRecord.customization) : "",
      guestMerges: JSON.stringify(mergedGuests),
      updatedAt: now,
    };

    if (existing) {
      await tablesDB.updateRow({
        databaseId: appwriteConfig.databaseId,
        tableId: COLLECTIONS.carts,
        rowId: existing.$id,
        data: payload,
      });
    } else {
      await tablesDB.createRow({
        databaseId: appwriteConfig.databaseId,
        tableId: COLLECTIONS.carts,
        rowId: ID.unique(),
        data: payload,
        permissions: [
          Permission.read(Role.user(uid)),
          Permission.update(Role.user(uid)),
          Permission.delete(Role.user(uid)),
        ],
      });
    }
  }));

  const rows = await listUserCartRows(uid);
  return hydrateCartRows(rows);
}

export async function addUserCartItem(uid, item) {
  const tablesDB = getAppwriteTablesDB();
  const existing = await findCartItemRow(uid, item.id);
  const now = new Date().toISOString();
  if (existing) {
    const quantity = Number.isSafeInteger(existing.quantity) && existing.quantity > 0
      ? existing.quantity
      : 0;
    await tablesDB.updateRow({
      databaseId: appwriteConfig.databaseId,
      tableId: COLLECTIONS.carts,
      rowId: existing.$id,
      data: {
        quantity: quantity + 1,
        customization: item.customization ? JSON.stringify(item.customization) : "",
        updatedAt: now,
      },
    });
  } else {
    await tablesDB.createRow({
      databaseId: appwriteConfig.databaseId,
      tableId: COLLECTIONS.carts,
      rowId: ID.unique(),
      data: {
        uid,
        productId: item.id,
        quantity: 1,
        customization: item.customization ? JSON.stringify(item.customization) : "",
        guestMerges: "{}",
        updatedAt: now,
      },
      permissions: [
        Permission.read(Role.user(uid)),
        Permission.update(Role.user(uid)),
        Permission.delete(Role.user(uid)),
      ],
    });
  }
  notifyCartSynced(uid);
}

export async function removeUserCartItem(uid, productId) {
  const existing = await findCartItemRow(uid, productId);
  if (existing) {
    await getAppwriteTablesDB().deleteRow({
      databaseId: appwriteConfig.databaseId,
      tableId: COLLECTIONS.carts,
      rowId: existing.$id,
    });
  }
  notifyCartSynced(uid);
}

export async function clearUserCart(uid) {
  const tablesDB = getAppwriteTablesDB();
  const rows = await listUserCartRows(uid);
  await Promise.all(rows.map((row) => tablesDB.deleteRow({
    databaseId: appwriteConfig.databaseId,
    tableId: COLLECTIONS.carts,
    rowId: row.$id,
  })));
  notifyCartSynced(uid);
}

export async function setUserCartItemQuantity(uid, productId, quantity) {
  if (!Number.isSafeInteger(quantity) || quantity < 1) {
    throw new Error("Cart quantity must be a positive whole number.");
  }
  const tablesDB = getAppwriteTablesDB();
  const existing = await findCartItemRow(uid, productId);
  const now = new Date().toISOString();
  if (existing) {
    await tablesDB.updateRow({
      databaseId: appwriteConfig.databaseId,
      tableId: COLLECTIONS.carts,
      rowId: existing.$id,
      data: { quantity, updatedAt: now },
    });
  } else {
    await tablesDB.createRow({
      databaseId: appwriteConfig.databaseId,
      tableId: COLLECTIONS.carts,
      rowId: ID.unique(),
      data: {
        uid,
        productId,
        quantity,
        guestMerges: "{}",
        updatedAt: now,
      },
      permissions: [
        Permission.read(Role.user(uid)),
        Permission.update(Role.user(uid)),
        Permission.delete(Role.user(uid)),
      ],
    });
  }
  notifyCartSynced(uid);
}

export function saveGuestCart(cartId, items) {
  try {
    window.localStorage.setItem("mekala-guest-cart", JSON.stringify({ cartId, items: serializeCart(items) }));
  } catch (error) {
    throw new Error(`Could not save your guest cart in this browser: ${error.message}`);
  }
}

export function readGuestCart() {
  try {
    const raw = window.localStorage.getItem("mekala-guest-cart");
    if (!raw) return { cartId: window.crypto.randomUUID(), items: [], error: "" };

    const data = JSON.parse(raw);
    if (!data || typeof data.cartId !== "string" || !data.items || typeof data.items !== "object") {
      throw new Error("Saved cart data is invalid.");
    }
    return { cartId: data.cartId, items: hydrateCart(data.items), error: "" };
  } catch (error) {
    return {
      cartId: window.crypto.randomUUID(),
      items: [],
      error: `Could not read the saved guest cart: ${error.message}`,
    };
  }
}

export function clearGuestCart() {
  try {
    window.localStorage.removeItem("mekala-guest-cart");
  } catch (error) {
    throw new Error(`Could not clear the guest cart from this browser: ${error.message}`);
  }
}

export function getCartErrorMessage(error) {
  if (error?.code === 401 || error?.code === 403 || /permission|unauthorized/i.test(error?.message || "")) {
    return "Cart sync was denied. Confirm you are signed in and the Appwrite carts table permissions are configured.";
  }
  return error?.message || "Could not update your cart. Please try again.";
}
