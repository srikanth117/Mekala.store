import {
  COLLECTIONS,
  Query,
  appwriteConfig,
  executeStoreFunction,
  getAppwriteTablesDB,
  subscribeChannels,
  tableRowsChannel,
} from "./appwrite.js";
import { getCurrentUser } from "./authService.js";

export const rewardTiers = [30, 20, 10];
const pendingOrderKeys = new Map();

function getLocalDate() {
  const dateParts = new Intl.DateTimeFormat("en-CA", {
    timeZone: "Asia/Kolkata",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).formatToParts(new Date());
  const values = Object.fromEntries(dateParts.map(({ type, value }) => [type, value]));
  return `${values.year}-${values.month}-${values.day}`;
}

function normalizeOrder(doc) {
  if (!doc) return null;
  let items = doc.items;
  if (typeof items === "string") {
    try {
      items = JSON.parse(items);
    } catch {
      items = [];
    }
  }
  return {
    ...doc,
    id: doc.orderId || doc.$id,
    items: Array.isArray(items) ? items : [],
    rewardIndex: doc.rewardIndex === -1 ? undefined : doc.rewardIndex,
  };
}

function normalizePersonalDiscount(discount) {
  if (!discount) return null;
  const today = getLocalDate();
  const discountType = discount.discountType === "fixed" ? "fixed" : "percentage";
  const discountValue = Number(discount.discountValue ?? discount.percent);
  if (!Number.isFinite(discountValue)
    || (discountType === "percentage" && (discountValue <= 0 || discountValue > 90))
    || (discountType === "fixed" && (discountValue <= 0 || discountValue > 10000000))) return null;

  let status = "available";
  if (discount.consumedByOrderId || discount.status === "used") status = "used";
  else if (discount.reservedByOrderId) status = "applied";
  else if (discount.status === "expired" || (discount.expiresAt && discount.expiresAt < today)) status = "expired";
  else if (discount.deleted || discount.active === false || discount.status === "inactive") status = "inactive";
  else if (discount.startsAt && discount.startsAt > today) status = "inactive";

  return {
    id: discount.$id || discount.discountId,
    discountId: discount.discountId || discount.$id,
    ...discount,
    discountType,
    discountValue,
    percent: discountType === "percentage" ? discountValue : 0,
    status,
  };
}

function getRewardIndex(order) {
  if (Number.isSafeInteger(order.rewardIndex) && order.rewardIndex >= 0) return order.rewardIndex;
  return rewardTiers.indexOf(Number(order.rewardAppliedPercent));
}

function buildRewardProgress(authUser, profile, accountOrders, rewardRows) {
  const completedOrders = accountOrders.filter((order) => order.status === "completed").length;
  const rewardRedemptions = rewardRows.map((reward) => ({
    id: reward.$id || reward.rewardId,
    ...reward,
  }));
  const recordedOrderIds = new Set(rewardRedemptions.map((reward) => reward.orderId).filter(Boolean));
  const legacyRestoredIndices = [];

  accountOrders.forEach((order) => {
    const orderId = order.id || order.orderId || order.$id;
    const rewardIndex = getRewardIndex(order);
    if (rewardIndex < 0 || rewardIndex >= rewardTiers.length || recordedOrderIds.has(orderId)) return;
    if (order.rewardRestored === true) {
      legacyRestoredIndices.push(rewardIndex);
      rewardRedemptions.push({
        id: `legacy-${orderId}`,
        rewardId: `legacy-${orderId}`,
        orderId,
        rewardIndex,
        discountPercent: Number(order.rewardAppliedPercent) || rewardTiers[rewardIndex],
        status: "restored",
      });
    } else if (order.rewardReserved === true
      || (order.paymentMethod === "upi" && order.paymentStatus === "pending")) {
      rewardRedemptions.push({
        id: `legacy-${orderId}`,
        rewardId: `legacy-${orderId}`,
        orderId,
        rewardIndex,
        discountPercent: Number(order.rewardAppliedPercent) || rewardTiers[rewardIndex],
        status: "reserved",
      });
    } else if (order.rewardConsumed === true) {
      rewardRedemptions.push({
        id: `legacy-${orderId}`,
        rewardId: `legacy-${orderId}`,
        orderId,
        rewardIndex,
        discountPercent: Number(order.rewardAppliedPercent) || rewardTiers[rewardIndex],
        status: "used",
      });
    }
  });

  const activeIndices = new Set(rewardRedemptions
    .filter((reward) => ["used", "reserved"].includes(reward.status))
    .map((reward) => reward.rewardIndex));
  const profileRestoredIndices = Array.isArray(profile?.restoredRewardIndices)
    ? profile.restoredRewardIndices
    : [];
  const restoredRewardIndices = [...new Set([...profileRestoredIndices, ...legacyRestoredIndices])]
    .filter((index) => Number.isSafeInteger(index)
      && index >= 0
      && index < rewardTiers.length
      && !activeIndices.has(index));
  const usedRewardOrders = Math.max(0, Math.min(3, Number(profile?.rewardUsedCount) || 0));
  const legacyUsedCount = [...activeIndices].reduce((count, index) => Math.max(count, index + 1), 0);
  const restoredIndex = restoredRewardIndices.sort((left, right) => left - right)[0];
  let rewardLevelCount = restoredIndex ?? Math.max(completedOrders, usedRewardOrders, legacyUsedCount);
  while (activeIndices.has(rewardLevelCount) && rewardLevelCount < rewardTiers.length) rewardLevelCount += 1;

  return {
    verifiedPhone: authUser.phoneNumber || profile?.phoneNumber || "",
    accountVerified: true,
    completedOrders,
    usedRewardOrders,
    restoredRewardIndices,
    rewardRedemptions,
    rewardLevelCount,
    nextDiscountPercent: rewardTiers[rewardLevelCount] || 0,
  };
}

function getIdempotencyKey(uid) {
  const storageKey = `mekala-order-idempotency:${uid}`;
  try {
    const stored = window.sessionStorage.getItem(storageKey);
    if (stored) return stored;
    const key = globalThis.crypto?.randomUUID?.().replace(/-/g, "")
      || `${Date.now()}${Math.random().toString(36).slice(2, 18)}`;
    window.sessionStorage.setItem(storageKey, key);
    return key;
  } catch {
    if (!pendingOrderKeys.has(uid)) {
      pendingOrderKeys.set(uid, globalThis.crypto?.randomUUID?.().replace(/-/g, "")
        || `${Date.now()}${Math.random().toString(36).slice(2, 18)}`);
    }
    return pendingOrderKeys.get(uid);
  }
}

function clearIdempotencyKey(uid, key) {
  pendingOrderKeys.delete(uid);
  try {
    if (window.sessionStorage.getItem(`mekala-order-idempotency:${uid}`) === key) {
      window.sessionStorage.removeItem(`mekala-order-idempotency:${uid}`);
    }
  } catch {
    // Storage is optional; the in-memory key is cleared after successful placement.
  }
}

export async function createCashOnDeliveryOrder({
  user,
  customerName,
  email,
  phone,
  address,
  deliveryDate,
  items,
  rewardApplied = false,
  rewardPercent = 0,
  personalDiscountApplied = false,
  personalDiscountId = "",
  fulfillment: requestedFulfillment,
  paymentMethod = "cash_on_delivery",
  upiTransactionId = "",
  couponCode = "",
  shippingMethodRecordKey = "",
}) {
  const authUser = await getCurrentUser();
  if (!authUser || authUser.uid !== user?.uid) {
    throw new Error("Sign in to place a Cash on Delivery order.");
  }
  if (!items.length || items.length > 20) {
    throw new Error("Your basket must contain between 1 and 20 products.");
  }

  let fulfillment = requestedFulfillment;
  if (!fulfillment) {
    fulfillment = "Pickup";
    try {
      const locationSelection = JSON.parse(window.localStorage.getItem("mekala-location-selection-v1") || "{}");
      if (locationSelection.fulfillment === "Delivery") fulfillment = "Delivery";
    } catch {
      fulfillment = "Pickup";
    }
  }

  const idempotencyKey = getIdempotencyKey(authUser.uid);
  try {
    const result = await executeStoreFunction("/createOrder", {
      idempotencyKey,
      customerName: customerName.trim(),
      email: email.trim(),
      phone: (authUser.phoneNumber || phone).trim(),
      address: address.trim(),
      deliveryDate,
      fulfillment,
      items: items.map((item) => ({
        id: item.baseProductId || item.id.split("__", 1)[0],
        cartItemId: item.id,
        quantity: item.quantity,
        ...(item.customization || {}),
      })),
      rewardApplied: Boolean(rewardApplied),
      rewardPercent: rewardApplied ? Number(rewardPercent) : 0,
      personalDiscountApplied: Boolean(personalDiscountApplied),
      ...(personalDiscountApplied ? { personalDiscountId } : {}),
      ...(couponCode ? { couponCode: couponCode.trim().toUpperCase() } : {}),
      ...(shippingMethodRecordKey ? { shippingMethodRecordKey } : {}),
      paymentMethod,
      upiTransactionId: paymentMethod === "upi" ? upiTransactionId.trim() : "",
    });
    clearIdempotencyKey(authUser.uid, idempotencyKey);
    return result?.order || result;
  } catch (error) {
    const errorCode = String(error?.code || "");
    if (["invalid-argument", "failed-precondition", "permission-denied"].includes(errorCode)) {
      clearIdempotencyKey(authUser.uid, idempotencyKey);
    }
    throw error;
  }
}

export async function getOrder(orderId) {
  const authUser = await getCurrentUser();
  if (!authUser) throw new Error("Sign in to view this order.");
  try {
    const snapshot = await getAppwriteTablesDB().getRow({
      databaseId: appwriteConfig.databaseId,
      tableId: COLLECTIONS.orders,
      rowId: orderId,
    });
    if (snapshot.uid !== authUser.uid) {
      throw new Error("You do not have access to this order.");
    }
    return normalizeOrder(snapshot);
  } catch (error) {
    if (error?.code === 404) throw new Error("Order not found.");
    if (error?.code === 401 || error?.code === 403) throw new Error("You do not have access to this order.");
    throw error;
  }
}

async function listMyOrders(uid) {
  const response = await getAppwriteTablesDB().listRows({
    databaseId: appwriteConfig.databaseId,
    tableId: COLLECTIONS.orders,
    queries: [Query.equal("uid", uid), Query.orderDesc("createdAt"), Query.limit(100)],
  });
  return response.rows.map(normalizeOrder);
}

export function subscribeToMyOrders(user, onOrders, onError) {
  if (!user?.uid) throw new Error("Sign in to view your orders.");
  let active = true;

  const refresh = async () => {
    try {
      const authUser = await getCurrentUser();
      if (!authUser || authUser.uid !== user.uid) throw new Error("Sign in to view your orders.");
      const orders = await listMyOrders(authUser.uid);
      if (active) onOrders(orders);
    } catch (error) {
      if (active && onError) onError(error);
    }
  };

  void refresh();

  const stopRealtime = subscribeChannels(
    tableRowsChannel(COLLECTIONS.orders),
    (event) => {
      if (!event?.payload?.uid || event.payload.uid === user.uid) {
        void refresh();
      }
    },
    onError,
  );

  return () => {
    active = false;
    stopRealtime();
  };
}

export async function getPersonalDiscounts(user) {
  const authUser = await getCurrentUser();
  if (!authUser || authUser.uid !== user?.uid) throw new Error("Sign in to view your personal offers.");
  const response = await getAppwriteTablesDB().listRows({
    databaseId: appwriteConfig.databaseId,
    tableId: COLLECTIONS.personalDiscounts,
    queries: [Query.equal("customerUid", authUser.uid), Query.limit(100)],
  });
  return response.rows
    .map(normalizePersonalDiscount)
    .filter((discount) => discount && !discount.deleted);
}

export async function getPersonalDiscount(user) {
  const discounts = await getPersonalDiscounts(user);
  return discounts[0] || null;
}

export function subscribeToPersonalDiscounts(user, onDiscounts, onError) {
  if (!user?.uid) throw new Error("Sign in to view your personal offers.");
  let active = true;

  const refresh = async () => {
    try {
      const discounts = await getPersonalDiscounts(user);
      if (active) onDiscounts(discounts);
    } catch (error) {
      if (active && onError) onError(error);
    }
  };

  void refresh();

  const stopRealtime = subscribeChannels(
    tableRowsChannel(COLLECTIONS.personalDiscounts),
    (event) => {
      if (!event?.payload?.customerUid || event.payload.customerUid === user.uid) {
        void refresh();
      }
    },
    onError,
  );

  return () => {
    active = false;
    stopRealtime();
  };
}

async function getUserProfileOrEmpty(uid) {
  try {
    return await getAppwriteTablesDB().getRow({
      databaseId: appwriteConfig.databaseId,
      tableId: COLLECTIONS.users,
      rowId: uid,
    });
  } catch (error) {
    if (error?.code === 404) return {};
    throw error;
  }
}

export async function getRewardProgress(user) {
  const authUser = await getCurrentUser();
  if (!authUser || authUser.uid !== user?.uid) throw new Error("Sign in to view your rewards.");
  const tablesDB = getAppwriteTablesDB();
  const [ordersRes, profile, rewardsRes] = await Promise.all([
    tablesDB.listRows({
      databaseId: appwriteConfig.databaseId,
      tableId: COLLECTIONS.orders,
      queries: [Query.equal("uid", authUser.uid), Query.limit(100)],
    }),
    getUserProfileOrEmpty(authUser.uid),
    tablesDB.listRows({
      databaseId: appwriteConfig.databaseId,
      tableId: COLLECTIONS.rewardRedemptions,
      queries: [Query.equal("customerUid", authUser.uid), Query.limit(100)],
    }),
  ]);
  return buildRewardProgress(
    authUser,
    profile,
    ordersRes.rows.map(normalizeOrder),
    rewardsRes.rows,
  );
}

export function subscribeToRewardProgress(user, onProgress, onError) {
  if (!user?.uid) throw new Error("Sign in to view your rewards.");
  let active = true;

  const refresh = async () => {
    try {
      const progress = await getRewardProgress(user);
      if (active) onProgress(progress);
    } catch (error) {
      if (active && onError) onError(error);
    }
  };

  void refresh();

  const channels = [
    tableRowsChannel(COLLECTIONS.users, user.uid),
    tableRowsChannel(COLLECTIONS.orders),
    tableRowsChannel(COLLECTIONS.rewardRedemptions),
  ];
  const stopRealtime = subscribeChannels(channels, () => {
    void refresh();
  }, onError);

  return () => {
    active = false;
    stopRealtime();
  };
}
