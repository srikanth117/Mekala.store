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
    const product = getProductById(record.productId);
    if (!product || !Number.isSafeInteger(record?.quantity) || record.quantity < 1) return [];
    return [{ ...product, quantity: record.quantity }];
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
  if (!getProductById(productId)) throw new Error("This product is no longer available.");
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
    if (getProductById(item.id) && Number.isSafeInteger(item.quantity) && item.quantity > 0) {
      cart[item.id] = { quantity: item.quantity };
    }
    return cart;
  }, {});
}

export function hydrateCart(data) {
  if (!data || typeof data !== "object" || Array.isArray(data)) return [];
  return Object.entries(data).flatMap(([id, record]) => {
    const product = getProductById(id);
    if (!product || !Number.isSafeInteger(record?.quantity) || record.quantity < 1) return [];
    return [{ ...product, quantity: record.quantity }];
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

export async function addUserCartItem(uid, productId) {
  const tablesDB = getAppwriteTablesDB();
  const existing = await findCartItemRow(uid, productId);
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
        productId,
        quantity: 1,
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
