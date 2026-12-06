const crypto = require("node:crypto");
const defaultProducts = require("./catalog.json");
const {
  COLLECTIONS,
  FunctionError,
  ID,
  Permission,
  Query,
  Role,
  deserializeOrder,
  listAllRows,
} = require("./appwriteClient");

const rewardTiers = [30, 20, 10];
const orderStatuses = ["pending_confirmation", "pending"];

function fail(code, message) {
  throw new FunctionError(code, message);
}

function isValidDate(value) {
  if (typeof value !== "string" || !/^\d{4}-\d{2}-\d{2}$/.test(value)) return false;
  const parsed = new Date(`${value}T00:00:00.000Z`);
  return Number.isFinite(parsed.getTime()) && parsed.toISOString().slice(0, 10) === value;
}

function getLocalDate() {
  const parts = new Intl.DateTimeFormat("en-CA", {
    timeZone: "Asia/Kolkata",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).formatToParts(new Date());
  const values = Object.fromEntries(parts.map(({ type, value }) => [type, value]));
  return `${values.year}-${values.month}-${values.day}`;
}

function isDiscountEligible(discount, uid, nowDate = getLocalDate()) {
  const expiresAt = discount?.expiresAt;
  const startsAt = discount?.startsAt;
  const expirationEligible = expiresAt === undefined || expiresAt === null || expiresAt === ""
    || (isValidDate(expiresAt) && expiresAt >= nowDate);
  const startEligible = startsAt === undefined || startsAt === null || startsAt === ""
    || (isValidDate(startsAt) && startsAt <= nowDate);
  const discountType = discount?.discountType || "percentage";
  const discountValue = Number(discount?.discountValue ?? discount?.percent);
  const minimumOrderAmount = Number(discount?.minimumOrderAmount ?? 0);
  const maximumDiscountAmount = Number(discount?.maximumDiscountAmount ?? 0);
  return Boolean(
    discount
    && discount.customerUid === uid
    && discount.active === true
    && discount.deleted !== true
    && (!discount.status || discount.status === "active")
    && !discount.consumedByOrderId
    && !discount.reservedByOrderId
    && startEligible
    && expirationEligible
    && Number.isFinite(discountValue)
    && Number.isFinite(minimumOrderAmount)
    && minimumOrderAmount >= 0
    && minimumOrderAmount <= 10000000
    && Number.isFinite(maximumDiscountAmount)
    && maximumDiscountAmount >= 0
    && maximumDiscountAmount <= 10000000
    && (discountType === "percentage"
      ? discountValue >= 1 && discountValue <= 90
      : discountType === "fixed"
        ? discountValue >= 1 && discountValue <= 10000000
        : false),
  );
}

function getPersonalDiscountAmount(discount, subtotal) {
  const discountType = discount?.discountType || "percentage";
  const discountValue = Number(discount?.discountValue ?? discount?.percent);
  const minimumOrderAmount = Number(discount?.minimumOrderAmount || 0);
  if (!Number.isFinite(subtotal) || subtotal < minimumOrderAmount) return 0;
  let amount = discountType === "fixed"
    ? discountValue
    : subtotal * discountValue / 100;
  const maximumDiscountAmount = Number(discount?.maximumDiscountAmount || 0);
  if (maximumDiscountAmount > 0) amount = Math.min(amount, maximumDiscountAmount);
  return money(Math.min(amount, subtotal));
}

function getEligibleRewardPercent(completedOrderCount, usedCount) {
  const level = Math.max(completedOrderCount, usedCount);
  return rewardTiers[level] || 0;
}

function getEligibleRewardIndex(completedOrderCount, usedCount, restoredIndices = []) {
  const restoredIndex = restoredIndices
    .filter((index) => Number.isSafeInteger(index) && index >= 0 && index < rewardTiers.length)
    .sort((left, right) => left - right)[0];
  return restoredIndex ?? Math.max(completedOrderCount, usedCount);
}

function money(value) {
  return Math.round(value * 100) / 100;
}

async function loadCatalog(tablesDB, databaseId, log) {
  const productsById = new Map(defaultProducts.map((product) => [product.id, product]));
  const applyOverride = (id, override) => {
    if (!override || typeof override !== "object") return;
    if (override.deleted === true) {
      productsById.delete(id);
      return;
    }
    productsById.set(id, { ...productsById.get(id), ...override, id });
  };
  try {
    const rows = await listAllRows(tablesDB, databaseId, COLLECTIONS.catalogProducts);
    rows.forEach((product) => applyOverride(product.productId || product.$id, product));
  } catch (error) {
    if (log) {
      log(`Catalog overrides could not be loaded; using built-in catalog: ${error?.message || error}`);
    }
  }
  return productsById;
}

function validateRequestedItems(inputItems) {
  if (!Array.isArray(inputItems) || inputItems.length < 1 || inputItems.length > 20) {
    fail("invalid-argument", "Your basket must contain between 1 and 20 products.");
  }
  const seen = new Set();
  return inputItems.map((item) => {
    if (!item || typeof item.id !== "string" || !/^[a-z0-9][a-z0-9_-]{0,79}$/.test(item.id)
      || seen.has(item.id)) {
      fail("invalid-argument", "Your basket contains an invalid or repeated product.");
    }
    seen.add(item.id);
    if (!Number.isSafeInteger(item.quantity) || item.quantity < 1 || item.quantity > 100) {
      fail("invalid-argument", "Product quantities must be whole numbers between 1 and 100.");
    }
    return { id: item.id, quantity: item.quantity };
  });
}

function normalizeItems(requestedItems, catalog) {
  return requestedItems.map((item) => {
    const product = catalog.get(item.id);
    if (!product || product.deleted === true || typeof product.name !== "string"
      || typeof product.weight !== "string" || !Number.isFinite(product.price) || product.price <= 0) {
      fail("failed-precondition", "A product in your basket is no longer available.");
    }
    return {
      id: item.id,
      name: product.name,
      weight: product.weight,
      quantity: item.quantity,
      unitPrice: money(product.price),
    };
  });
}

function validateOrderInput(data, auth) {
  const customerName = typeof data.customerName === "string" ? data.customerName.trim() : "";
  const email = auth.token.email || (typeof data.email === "string" ? data.email.trim() : "");
  const phone = auth.token.phone_number || (typeof data.phone === "string" ? data.phone.trim() : "");
  const rewardPhone = typeof auth.token.phone_number === "string" ? auth.token.phone_number : "";
  const address = typeof data.address === "string" ? data.address.trim() : "";
  const deliveryDate = data.deliveryDate;
  const fulfillment = data.fulfillment;
  const paymentMethod = data.paymentMethod;
  const upiTransactionId = typeof data.upiTransactionId === "string"
    ? data.upiTransactionId.trim()
    : "";
  if (!customerName || customerName.length > 80) {
    fail("invalid-argument", "Enter a valid customer name.");
  }
  if (typeof email !== "string" || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email) || email.length > 254) {
    fail("invalid-argument", "Enter a valid email address.");
  }
  if (typeof phone !== "string" || !phone || phone.length > 24) {
    fail("invalid-argument", "Enter a valid phone number.");
  }
  if (address.length < 5 || address.length > 500) {
    fail("invalid-argument", "Enter a delivery address between 5 and 500 characters.");
  }
  if (!isValidDate(deliveryDate) || deliveryDate <= getLocalDate()
    || new Date(`${deliveryDate}T00:00:00.000Z`).getUTCDay() !== 0) {
    fail("invalid-argument", "Choose a future Sunday delivery date.");
  }
  if (!["Pickup", "Delivery"].includes(fulfillment)) {
    fail("invalid-argument", "Choose Pickup or Delivery fulfillment.");
  }
  if (!["cash_on_delivery", "upi"].includes(paymentMethod)) {
    fail("invalid-argument", "Choose a valid payment method.");
  }
  if (paymentMethod === "upi" && (upiTransactionId.length < 6 || upiTransactionId.length > 80)) {
    fail("invalid-argument", "Enter a valid UPI transaction reference.");
  }
  return { customerName, email, phone, rewardPhone, address, deliveryDate, fulfillment, paymentMethod, upiTransactionId };
}

function getRequestHash(normalized, items, rewardApplied, personalDiscountId) {
  const content = {
    ...normalized,
    items: items.map((item) => ({ id: item.id, quantity: item.quantity })),
    rewardApplied,
    personalDiscountId: personalDiscountId || "",
    paymentMethod: normalized.paymentMethod,
    upiTransactionId: normalized.upiTransactionId,
  };
  return crypto.createHash("sha256").update(JSON.stringify(content)).digest("hex");
}

async function getRowOrNull(tablesDB, databaseId, tableId, rowId) {
  try {
    return await tablesDB.getRow({ databaseId, tableId, rowId });
  } catch (error) {
    if (error?.code === 404) return null;
    throw error;
  }
}

async function loadRewardProgress(tablesDB, databaseId, uid) {
  const [orders, redemptions] = await Promise.all([
    listAllRows(tablesDB, databaseId, COLLECTIONS.orders, [Query.equal("uid", uid)]),
    listAllRows(tablesDB, databaseId, COLLECTIONS.rewardRedemptions, [Query.equal("customerUid", uid)]),
  ]);
  const redemptionByIndex = new Map(redemptions
    .filter((reward) => Number.isSafeInteger(reward.rewardIndex))
    .map((reward) => [reward.rewardIndex, reward]));
  const completed = new Set();
  let legacyUsedCount = 0;
  const activeIndices = new Set();
  const restoredIndices = new Set();
  redemptions.forEach((redemption) => {
    const index = redemption.rewardIndex;
    if (redemption.status === "used" || redemption.status === "reserved") {
      activeIndices.add(index);
      legacyUsedCount = Math.max(legacyUsedCount, index + 1);
    } else if (redemption.status === "restored") {
      restoredIndices.add(index);
    }
  });
  orders.forEach((data) => {
    const orderId = data.orderId || data.$id;
    if (data.status === "completed") completed.add(orderId);
    const rewardIndex = Number.isSafeInteger(data.rewardIndex) && data.rewardIndex >= 0
      ? data.rewardIndex
      : rewardTiers.indexOf(Number(data.rewardAppliedPercent));
    if (rewardIndex >= 0 && rewardIndex < rewardTiers.length && !redemptionByIndex.has(rewardIndex)) {
      if (data.rewardRestored === true) {
        restoredIndices.add(rewardIndex);
      } else if (data.rewardReserved === true
        || (data.paymentMethod === "upi" && data.paymentStatus === "pending")
        || data.rewardConsumed === true) {
        activeIndices.add(rewardIndex);
        legacyUsedCount = Math.max(legacyUsedCount, rewardIndex + 1);
      }
    }
  });
  return {
    completedOrderCount: completed.size,
    legacyUsedCount,
    restoredIndices: [...restoredIndices].filter((index) => !activeIndices.has(index)),
  };
}

function getRewardDocId(uid, rewardIndex) {
  return crypto.createHash("sha256").update(`${uid}:order:${rewardIndex + 1}`).digest("hex").slice(0, 32);
}

async function createOrderHandler(context) {
  const { auth, data = {}, tablesDB, databaseId, log } = context;
  if (!auth?.uid) fail("unauthenticated", "Sign in before creating an order.");
  const idempotencyKey = data.idempotencyKey;
  if (typeof idempotencyKey !== "string" || !/^[A-Za-z0-9_-]{16,128}$/.test(idempotencyKey)) {
    fail("invalid-argument", "Refresh checkout and try placing your order again.");
  }
  const rewardApplied = data.rewardApplied === true;
  const personalDiscountId = data.personalDiscountApplied === true
    ? (typeof data.personalDiscountId === "string" && data.personalDiscountId
      ? data.personalDiscountId
      : auth.uid)
    : "";
  const personalDiscountApplied = Boolean(personalDiscountId);
  if (personalDiscountId && !/^[A-Za-z0-9_.-]{1,128}$/.test(personalDiscountId)) {
    fail("invalid-argument", "Choose a valid personal discount.");
  }
  if (rewardApplied && personalDiscountApplied) {
    fail("invalid-argument", "Only one reward or personal discount can be used per order.");
  }
  if (data.fulfillment !== "Pickup" && data.fulfillment !== "Delivery") {
    fail("invalid-argument", "Choose Pickup or Delivery fulfillment.");
  }

  const normalized = validateOrderInput(data, auth);
  const requestedItems = validateRequestedItems(data.items);
  const uid = auth.uid;
  const orderId = crypto.createHash("sha256").update(`${uid}:${idempotencyKey}`).digest("hex").slice(0, 32);
  const requestHash = getRequestHash(normalized, requestedItems, rewardApplied, personalDiscountId);

  const previousOrder = await getRowOrNull(tablesDB, databaseId, COLLECTIONS.orders, orderId);
  if (previousOrder) {
    if (previousOrder.requestHash !== requestHash) {
      fail("already-exists", "This checkout request was already used for a different order.");
    }
    return deserializeOrder(previousOrder);
  }

  const catalog = await loadCatalog(tablesDB, databaseId, log);
  const items = normalizeItems(requestedItems, catalog);
  const subtotal = money(items.reduce((sum, item) => sum + item.unitPrice * item.quantity, 0));

  const [profileSnapshot, rewardProgress, discountSnapshot] = await Promise.all([
    getRowOrNull(tablesDB, databaseId, COLLECTIONS.users, uid),
    rewardApplied
      ? loadRewardProgress(tablesDB, databaseId, uid)
      : Promise.resolve({ completedOrderCount: 0, legacyUsedCount: 0, restoredIndices: [] }),
    personalDiscountApplied
      ? getRowOrNull(tablesDB, databaseId, COLLECTIONS.personalDiscounts, personalDiscountId)
      : Promise.resolve(null),
  ]);

  const usedCount = profileSnapshot
    ? Math.max(0, Math.min(3, Number(profileSnapshot.rewardUsedCount || 0)))
    : 0;
  const effectiveUsedCount = Math.max(usedCount, rewardProgress.legacyUsedCount);
  const profileRestoredIndices = profileSnapshot && Array.isArray(profileSnapshot.restoredRewardIndices)
    ? profileSnapshot.restoredRewardIndices
    : [];
  const restoredIndices = [...new Set([...profileRestoredIndices, ...rewardProgress.restoredIndices])];
  const rewardIndex = rewardApplied
    ? getEligibleRewardIndex(rewardProgress.completedOrderCount, effectiveUsedCount, restoredIndices)
    : -1;
  const rewardId = rewardApplied && rewardIndex < rewardTiers.length
    ? `${uid}_order_${rewardIndex + 1}`
    : "";
  const rewardDocId = rewardId ? getRewardDocId(uid, rewardIndex) : "";
  const rewardSnapshot = rewardDocId
    ? await getRowOrNull(tablesDB, databaseId, COLLECTIONS.rewardRedemptions, rewardDocId)
    : null;

  let rewardPercent = 0;
  let discountPercent = 0;
  let discountAmount = 0;
  let discountTitle = "";

  if (rewardApplied) {
    rewardPercent = rewardTiers[rewardIndex] || 0;
    if (!rewardPercent) fail("failed-precondition", "No account reward is available for this order.");
    if (rewardSnapshot && ["used", "reserved"].includes(rewardSnapshot.status)) {
      fail("failed-precondition", "This reward has already been redeemed.");
    }
    if (data.rewardPercent !== undefined && Number(data.rewardPercent) !== rewardPercent) {
      fail("failed-precondition", "Your reward changed. Refresh checkout and review the current offer.");
    }
  }
  if (personalDiscountApplied) {
    if (!discountSnapshot || !isDiscountEligible(discountSnapshot, uid)) {
      fail("failed-precondition", "This personal discount is no longer available.");
    }
    discountAmount = getPersonalDiscountAmount(discountSnapshot, subtotal);
    discountPercent = Number(discountSnapshot.discountValue ?? discountSnapshot.percent) || 0;
    if (!discountAmount) {
      fail("failed-precondition", "Your basket has not reached the minimum personal discount value.");
    }
    discountTitle = discountSnapshot.title || discountSnapshot.description || "Personal special discount";
  }

  const now = new Date().toISOString();
  const discount = rewardPercent
    ? money(subtotal * rewardPercent / 100)
    : discountAmount;
  const total = money(subtotal - discount);
  const reserved = normalized.paymentMethod === "upi";

  const orderDocData = {
    orderId,
    uid,
    customerName: normalized.customerName,
    email: normalized.email,
    phone: normalized.phone,
    rewardPhone: normalized.rewardPhone,
    address: normalized.address,
    deliveryDate: normalized.deliveryDate,
    fulfillment: normalized.fulfillment,
    items: JSON.stringify(items),
    subtotal,
    discount,
    total,
    paymentMethod: normalized.paymentMethod,
    paymentStatus: reserved ? "pending" : "due",
    upiTransactionId: reserved ? normalized.upiTransactionId : "",
    paymentVerified: false,
    status: orderStatuses[0],
    cancellationReason: "",
    rewardConsumed: rewardApplied && !reserved,
    rewardReserved: rewardApplied && reserved,
    rewardRestored: false,
    rewardId,
    rewardIndex: rewardApplied ? rewardIndex : -1,
    rewardAppliedPercent: rewardPercent,
    personalDiscountConsumed: personalDiscountApplied && !reserved,
    personalDiscountReserved: personalDiscountApplied && reserved,
    personalDiscountRestored: false,
    personalDiscountPercent: discountPercent,
    personalDiscountId: personalDiscountApplied ? personalDiscountId : "",
    personalDiscountTitle: personalDiscountApplied ? discountTitle : "",
    personalDiscountType: personalDiscountApplied ? (discountSnapshot.discountType || "percentage") : "",
    personalDiscountValue: personalDiscountApplied ? discountPercent : 0,
    personalDiscountAmount: personalDiscountApplied ? discountAmount : 0,
    requestHash,
    createdAt: now,
    updatedAt: now,
    pendingAt: now,
  };

  const ownerAndAdminRead = [
    Permission.read(Role.user(uid)),
    Permission.read(Role.label("admin")),
  ];

  let createdDoc;
  try {
    createdDoc = await tablesDB.createRow({
      databaseId,
      tableId: COLLECTIONS.orders,
      rowId: orderId,
      data: orderDocData,
      permissions: ownerAndAdminRead,
    });
  } catch (error) {
    if (error?.code === 409) {
      const existing = await getRowOrNull(tablesDB, databaseId, COLLECTIONS.orders, orderId);
      if (existing && existing.requestHash === requestHash) {
        return deserializeOrder(existing);
      }
      fail("already-exists", "This checkout request was already used for a different order.");
    }
    throw error;
  }

  if (rewardApplied) {
    const nextUsedCount = Math.max(effectiveUsedCount, rewardIndex + 1);
    const nextRestored = restoredIndices.filter((index) => index !== rewardIndex);
    if (profileSnapshot) {
      await tablesDB.updateRow({
        databaseId,
        tableId: COLLECTIONS.users,
        rowId: uid,
        data: {
          rewardUsedCount: nextUsedCount,
          restoredRewardIndices: nextRestored,
          updatedAt: now,
        },
      });
    } else {
      await tablesDB.createRow({
        databaseId,
        tableId: COLLECTIONS.users,
        rowId: uid,
        data: {
          uid,
          name: normalized.customerName,
          email: normalized.email,
          phoneNumber: normalized.phone,
          role: "customer",
          rewardUsedCount: nextUsedCount,
          restoredRewardIndices: nextRestored,
          createdAt: now,
          updatedAt: now,
        },
        permissions: [
          Permission.read(Role.user(uid)),
          Permission.update(Role.user(uid)),
          Permission.read(Role.label("admin")),
          Permission.update(Role.label("admin")),
        ],
      });
    }

    const rewardData = {
      rewardId,
      customerUid: uid,
      orderId,
      rewardIndex,
      discountPercent: rewardPercent,
      status: reserved ? "reserved" : "used",
      ...(reserved ? { reservedAt: now } : { redeemedAt: now }),
      updatedAt: now,
    };
    if (rewardSnapshot) {
      await tablesDB.updateRow({
        databaseId,
        tableId: COLLECTIONS.rewardRedemptions,
        rowId: rewardDocId,
        data: rewardData,
      });
    } else {
      await tablesDB.createRow({
        databaseId,
        tableId: COLLECTIONS.rewardRedemptions,
        rowId: rewardDocId,
        data: rewardData,
        permissions: ownerAndAdminRead,
      });
    }

    await tablesDB.createRow({
      databaseId,
      tableId: COLLECTIONS.rewardHistory,
      rowId: ID.unique(),
      data: {
        rewardId,
        orderId,
        customerUid: uid,
        status: reserved ? "reserved" : "used",
        discountPercent: rewardPercent,
        createdAt: now,
      },
      permissions: ownerAndAdminRead,
    });
  }

  if (personalDiscountApplied) {
    await tablesDB.updateRow({
      databaseId,
      tableId: COLLECTIONS.personalDiscounts,
      rowId: personalDiscountId,
      data: {
        status: reserved ? "active" : "used",
        ...(reserved
          ? { reservedByOrderId: orderId, reservedAt: now }
          : {
              consumedByOrderId: orderId,
              consumedAt: now,
              redeemedByUid: uid,
              redeemedOrderId: orderId,
              redeemedAt: now,
            }),
        updatedAt: now,
      },
    });
    await tablesDB.createRow({
      databaseId,
      tableId: COLLECTIONS.discountRedemptions,
      rowId: ID.unique(),
      data: {
        orderId,
        customerUid: uid,
        discountId: personalDiscountId,
        discountType: discountSnapshot.discountType || "percentage",
        discountValue: discountPercent,
        status: reserved ? "reserved" : "used",
        ...(reserved ? { reservedAt: now } : { redeemedAt: now }),
      },
      permissions: ownerAndAdminRead,
    });
  }

  return deserializeOrder(createdDoc);
}

module.exports = {
  createOrderHandler,
  getEligibleRewardIndex,
  getEligibleRewardPercent,
  getPersonalDiscountAmount,
  getRewardDocId,
  isDiscountEligible,
  normalizeItems,
  validateRequestedItems,
};
