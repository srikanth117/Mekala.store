const {
  COLLECTIONS,
  FunctionError,
  ID,
  Permission,
  Query,
  Role,
} = require("./appwriteClient");
const { requireAdmin } = require("./adminAuth");
const { getRewardDocId } = require("./createOrder");

const orderStatuses = [
  "pending_confirmation",
  "pending",
  "confirmed",
  "preparing",
  "ready",
  "out_for_delivery",
  "delivered",
  "completed",
  "cancelled",
];
const allowedNextStatuses = {
  pending_confirmation: ["confirmed", "cancelled"],
  pending: ["confirmed", "cancelled"],
  confirmed: ["preparing", "cancelled"],
  preparing: ["ready", "cancelled"],
  ready: ["out_for_delivery", "cancelled"],
  out_for_delivery: ["delivered", "cancelled"],
  delivered: ["completed"],
  completed: [],
  cancelled: [],
};
const timestampFields = {
  pending_confirmation: "pendingAt",
  confirmed: "confirmedAt",
  preparing: "preparingAt",
  ready: "readyAt",
  out_for_delivery: "outForDeliveryAt",
  delivered: "deliveredAt",
  completed: "completedAt",
  cancelled: "cancelledAt",
};

async function getRowOrNull(tablesDB, databaseId, tableId, rowId) {
  try {
    return await tablesDB.getRow({ databaseId, tableId, rowId });
  } catch (error) {
    if (error?.code === 404) return null;
    throw error;
  }
}

async function findRewardDoc(tablesDB, databaseId, rewardId, uid, rewardIndex) {
  const byQuery = await tablesDB.listRows({
    databaseId,
    tableId: COLLECTIONS.rewardRedemptions,
    queries: [Query.equal("rewardId", rewardId), Query.limit(1)],
  });
  if (byQuery.rows[0]) return byQuery.rows[0];
  if (uid && Number.isSafeInteger(rewardIndex) && rewardIndex >= 0) {
    return getRowOrNull(tablesDB, databaseId, COLLECTIONS.rewardRedemptions, getRewardDocId(uid, rewardIndex));
  }
  return getRowOrNull(tablesDB, databaseId, COLLECTIONS.rewardRedemptions, rewardId);
}

async function updateOrderHandler(context) {
  await requireAdmin(context);
  const { auth, data = {}, tablesDB, databaseId } = context;
  const { orderId, status } = data;
  const paymentStatus = data.paymentStatus;
  const cancellationReason = typeof data.cancellationReason === "string"
    ? data.cancellationReason.trim()
    : "";

  if (typeof orderId !== "string" || !/^[A-Za-z0-9_.-]{1,128}$/.test(orderId)) {
    throw new FunctionError("invalid-argument", "Choose a valid order.");
  }
  if (status !== undefined && !orderStatuses.includes(status)) {
    throw new FunctionError("invalid-argument", "Choose a valid order status.");
  }
  if (paymentStatus !== undefined && !["due", "pending", "collected", "refunded", "failed"].includes(paymentStatus)) {
    throw new FunctionError("invalid-argument", "Choose a valid payment status.");
  }
  if (status === undefined && paymentStatus === undefined) {
    throw new FunctionError("invalid-argument", "Choose an order status or payment update.");
  }
  if (status === "cancelled" && !cancellationReason) {
    throw new FunctionError("invalid-argument", "Enter a cancellation reason.");
  }

  const before = await getRowOrNull(tablesDB, databaseId, COLLECTIONS.orders, orderId);
  if (!before) {
    throw new FunctionError("not-found", "That order no longer exists.");
  }

  if (paymentStatus !== undefined
    && ((before.paymentStatus === "failed" && paymentStatus !== "failed")
      || (before.paymentStatus === "refunded" && paymentStatus !== "refunded")
      || (before.paymentStatus === "collected" && ["due", "pending", "failed"].includes(paymentStatus)))) {
    throw new FunctionError("failed-precondition", "This payment status cannot move backwards or reopen a failed payment.");
  }

  const beforeStatus = before.status || "pending_confirmation";
  const normalizedBeforeStatus = ["pending", "awaiting_confirmation"].includes(beforeStatus)
    ? "pending_confirmation"
    : beforeStatus;
  const nextStatus = status || beforeStatus;

  if (paymentStatus === "collected" && (beforeStatus === "cancelled" || nextStatus === "cancelled")) {
    throw new FunctionError("failed-precondition", "A cancelled order cannot be marked as paid.");
  }
  if (beforeStatus !== nextStatus && !allowedNextStatuses[normalizedBeforeStatus]?.includes(nextStatus)) {
    throw new FunctionError("failed-precondition", "This status change is not allowed in the order lifecycle.");
  }

  const cancelling = nextStatus === "cancelled" && beforeStatus !== "cancelled";
  const legacyPendingPayment = before.paymentMethod === "upi"
    && before.paymentStatus === "pending"
    && (before.rewardConsumed || before.personalDiscountConsumed);
  const releasePendingPayment = ["failed", "refunded"].includes(paymentStatus)
    && before.paymentMethod === "upi"
    && (before.rewardReserved || before.personalDiscountReserved || legacyPendingPayment);
  const restoreReward = (cancelling || releasePendingPayment)
    && (before.rewardConsumed || before.rewardReserved)
    && before.rewardRestored !== true;
  const restoreDiscount = (cancelling || releasePendingPayment)
    && (before.personalDiscountConsumed || before.personalDiscountReserved)
    && before.personalDiscountRestored !== true;
  const consumeReward = paymentStatus === "collected"
    && before.rewardReserved
    && before.rewardConsumed !== true;
  const consumeDiscount = paymentStatus === "collected"
    && before.personalDiscountReserved
    && before.personalDiscountConsumed !== true;

  const [profileSnapshot, discountSnapshot, rewardSnapshot] = await Promise.all([
    (restoreReward || consumeReward) && typeof before.uid === "string" && before.uid
      ? getRowOrNull(tablesDB, databaseId, COLLECTIONS.users, before.uid)
      : Promise.resolve(null),
    (restoreDiscount || consumeDiscount) && typeof before.personalDiscountId === "string" && before.personalDiscountId
      ? getRowOrNull(tablesDB, databaseId, COLLECTIONS.personalDiscounts, before.personalDiscountId)
      : Promise.resolve(null),
    (restoreReward || consumeReward) && typeof before.rewardId === "string" && before.rewardId
      ? findRewardDoc(tablesDB, databaseId, before.rewardId, before.uid, before.rewardIndex)
      : Promise.resolve(null),
  ]);

  if (consumeReward
    && (!rewardSnapshot || rewardSnapshot.orderId !== orderId || rewardSnapshot.status !== "reserved")) {
    throw new FunctionError("failed-precondition", "The reward reservation for this order could not be verified.");
  }
  if (consumeDiscount
    && (!discountSnapshot || discountSnapshot.reservedByOrderId !== orderId)) {
    throw new FunctionError("failed-precondition", "The personal discount reservation for this order could not be verified.");
  }
  if (restoreReward && before.rewardId
    && (!rewardSnapshot || rewardSnapshot.orderId !== orderId)) {
    throw new FunctionError("failed-precondition", "The reward redemption for this order could not be verified.");
  }
  if (restoreDiscount
    && (!discountSnapshot
      || (discountSnapshot.consumedByOrderId !== orderId
        && discountSnapshot.reservedByOrderId !== orderId))) {
    throw new FunctionError("failed-precondition", "The personal discount redemption for this order could not be verified.");
  }

  const now = new Date().toISOString();
  const ownerAndAdminRead = [
    ...(before.uid ? [Permission.read(Role.user(before.uid))] : []),
    Permission.read(Role.label("admin")),
  ];

  const update = {
    status: nextStatus,
    updatedAt: now,
  };
  if (timestampFields[nextStatus] && beforeStatus !== nextStatus) {
    update[timestampFields[nextStatus]] = now;
  }
  if (paymentStatus !== undefined) update.paymentStatus = paymentStatus;
  if (nextStatus === "cancelled") {
    update.cancellationReason = cancellationReason || before.cancellationReason || "";
  }

  if (consumeReward) {
    update.rewardConsumed = true;
    update.rewardReserved = false;
    if (rewardSnapshot && rewardSnapshot.orderId === orderId) {
      await tablesDB.updateRow({
        databaseId,
        tableId: COLLECTIONS.rewardRedemptions,
        rowId: rewardSnapshot.$id,
        data: {
          status: "used",
          redeemedAt: now,
          reservedAt: "",
          updatedAt: now,
        },
      });
      await tablesDB.createRow({
        databaseId,
        tableId: COLLECTIONS.rewardHistory,
        rowId: ID.unique(),
        data: {
          rewardId: before.rewardId,
          orderId,
          customerUid: before.uid || "",
          status: "used",
          discountPercent: Number(before.rewardAppliedPercent || 0),
          createdAt: now,
        },
        permissions: ownerAndAdminRead,
      });
    }
  }

  if (restoreReward) {
    const usedCount = profileSnapshot
      ? Math.max(0, Math.min(3, Number(profileSnapshot.rewardUsedCount || 0)))
      : 0;
    if (profileSnapshot && before.uid) {
      const restoredIndices = Array.isArray(profileSnapshot.restoredRewardIndices)
        ? profileSnapshot.restoredRewardIndices
        : [];
      const hasRewardIndex = Number.isSafeInteger(before.rewardIndex) && before.rewardIndex >= 0;
      await tablesDB.updateRow({
        databaseId,
        tableId: COLLECTIONS.users,
        rowId: before.uid,
        data: {
          ...(hasRewardIndex
            ? { restoredRewardIndices: [...new Set([...restoredIndices, before.rewardIndex])] }
            : { rewardUsedCount: Math.max(0, usedCount - 1) }),
          updatedAt: now,
        },
      });
    }
    if (rewardSnapshot && rewardSnapshot.orderId === orderId) {
      const reason = nextStatus === "cancelled" ? "order_cancelled" : `payment_${paymentStatus}`;
      await tablesDB.updateRow({
        databaseId,
        tableId: COLLECTIONS.rewardRedemptions,
        rowId: rewardSnapshot.$id,
        data: {
          status: "restored",
          restoredAt: now,
          reason,
          updatedAt: now,
        },
      });
      await tablesDB.createRow({
        databaseId,
        tableId: COLLECTIONS.rewardHistory,
        rowId: ID.unique(),
        data: {
          rewardId: before.rewardId,
          orderId,
          customerUid: before.uid || "",
          status: "restored",
          discountPercent: Number(before.rewardAppliedPercent || 0),
          reason,
          createdAt: now,
        },
        permissions: ownerAndAdminRead,
      });
    }
    update.rewardConsumed = false;
    update.rewardReserved = false;
    update.rewardRestored = true;
    update.rewardRestoredAt = now;
  }

  if (consumeDiscount) {
    if (discountSnapshot && discountSnapshot.reservedByOrderId === orderId) {
      await tablesDB.updateRow({
        databaseId,
        tableId: COLLECTIONS.personalDiscounts,
        rowId: discountSnapshot.$id,
        data: {
          status: "used",
          consumedByOrderId: orderId,
          consumedAt: now,
          redeemedByUid: before.uid || "",
          redeemedOrderId: orderId,
          redeemedAt: now,
          reservedByOrderId: "",
          reservedAt: "",
          updatedAt: now,
        },
      });
    }
    await tablesDB.createRow({
      databaseId,
      tableId: COLLECTIONS.discountRedemptions,
      rowId: ID.unique(),
      data: {
        orderId,
        customerUid: before.uid || "",
        discountId: before.personalDiscountId,
        discountType: discountSnapshot?.discountType || "percentage",
        discountValue: Number(discountSnapshot?.discountValue || before.personalDiscountValue || 0),
        status: "used",
        redeemedAt: now,
      },
      permissions: ownerAndAdminRead,
    });
    update.personalDiscountConsumed = true;
    update.personalDiscountReserved = false;
  }

  if (restoreDiscount) {
    const ownsRedemption = discountSnapshot
      && (discountSnapshot.consumedByOrderId === orderId
        || discountSnapshot.reservedByOrderId === orderId);
    if (ownsRedemption) {
      const expiresAt = discountSnapshot.expiresAt;
      const redeemedOrderId = discountSnapshot.redeemedOrderId || discountSnapshot.consumedByOrderId;
      const today = new Intl.DateTimeFormat("en-CA", {
        timeZone: "Asia/Kolkata",
        year: "numeric",
        month: "2-digit",
        day: "2-digit",
      }).format(new Date());
      const expired = typeof expiresAt === "string" && expiresAt && expiresAt < today;
      await tablesDB.updateRow({
        databaseId,
        tableId: COLLECTIONS.personalDiscounts,
        rowId: discountSnapshot.$id,
        data: {
          status: expired ? "expired" : discountSnapshot.active ? "active" : "inactive",
          ...(redeemedOrderId ? {
            lastRedeemedOrderId: redeemedOrderId,
            lastRedeemedByUid: discountSnapshot.redeemedByUid || before.uid || "",
            lastRedeemedAt: discountSnapshot.redeemedAt || discountSnapshot.consumedAt || now,
          } : {}),
          consumedByOrderId: "",
          consumedAt: "",
          redeemedByUid: "",
          redeemedOrderId: "",
          redeemedAt: "",
          reservedByOrderId: "",
          reservedAt: "",
          updatedAt: now,
        },
      });
    }
    const reason = nextStatus === "cancelled" ? "order_cancelled" : `payment_${paymentStatus}`;
    await tablesDB.createRow({
      databaseId,
      tableId: COLLECTIONS.discountRedemptions,
      rowId: ID.unique(),
      data: {
        orderId,
        customerUid: before.uid || "",
        discountId: before.personalDiscountId,
        discountType: discountSnapshot?.discountType || "percentage",
        discountValue: Number(discountSnapshot?.discountValue || before.personalDiscountValue || 0),
        status: "restored",
        reason,
        restoredAt: now,
      },
      permissions: ownerAndAdminRead,
    });
    update.personalDiscountConsumed = false;
    update.personalDiscountReserved = false;
    update.personalDiscountRestored = true;
    update.personalDiscountRestoredAt = now;
  }

  await tablesDB.updateRow({
    databaseId,
    tableId: COLLECTIONS.orders,
    rowId: orderId,
    data: update,
  });

  await tablesDB.createRow({
    databaseId,
    tableId: COLLECTIONS.orderStatusAudit,
    rowId: ID.unique(),
    data: {
      orderId,
      fromStatus: beforeStatus,
      toStatus: nextStatus,
      paymentStatus: paymentStatus || before.paymentStatus || "due",
      cancellationReason: nextStatus === "cancelled" ? cancellationReason || before.cancellationReason || "" : "",
      actorUid: auth.uid,
      actorEmail: auth.token.email || "",
      changedAt: now,
    },
    permissions: [Permission.read(Role.label("admin"))],
  });

  return {
    order: {
      id: orderId,
      status: nextStatus,
      paymentStatus: paymentStatus || before.paymentStatus || "due",
    },
  };
}

module.exports = {
  updateOrderHandler,
};
