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
const { requireAdmin } = require("./adminAuth");

const productCategories = ["Goat", "Sheep", "Mutton"];

function isValidDateOnly(value) {
  if (typeof value !== "string" || !/^\d{4}-\d{2}-\d{2}$/.test(value)) return false;
  const date = new Date(`${value}T00:00:00.000Z`);
  return Number.isFinite(date.getTime()) && date.toISOString().slice(0, 10) === value;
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

async function getRowOrNull(tablesDB, databaseId, tableId, rowId) {
  try {
    return await tablesDB.getRow({ databaseId, tableId, rowId });
  } catch (error) {
    if (error?.code === 404) return null;
    throw error;
  }
}

async function loadOrders(tablesDB, databaseId, limit = 200) {
  const response = await tablesDB.listRows({
    databaseId,
    tableId: COLLECTIONS.orders,
    queries: [Query.orderDesc("createdAt"), Query.limit(Math.min(limit, 100))],
  });
  const rows = [...response.rows];
  if (limit > 100 && response.rows.length === 100) {
    const page2 = await tablesDB.listRows({
      databaseId,
      tableId: COLLECTIONS.orders,
      queries: [
        Query.orderDesc("createdAt"),
        Query.limit(Math.min(limit - 100, 100)),
        Query.cursorAfter(response.rows[response.rows.length - 1].$id),
      ],
    });
    rows.push(...page2.rows);
  }
  return rows.map(deserializeOrder);
}

async function loadProducts(tablesDB, databaseId) {
  const rows = await listAllRows(tablesDB, databaseId, COLLECTIONS.catalogProducts);
  const productsById = new Map(defaultProducts.map((product) => [product.id, product]));
  rows.forEach((override) => {
    const id = override.productId || override.$id;
    if (override.deleted === true) {
      productsById.delete(id);
      return;
    }
    productsById.set(id, {
      ...productsById.get(id),
      id,
      name: override.name || productsById.get(id)?.name || "",
      category: override.category || productsById.get(id)?.category || "Goat",
      weight: override.weight || productsById.get(id)?.weight || "",
      price: Number(override.price ?? productsById.get(id)?.price ?? 0),
      ...(override.originalPrice ? { originalPrice: Number(override.originalPrice) } : {}),
      description: override.description || productsById.get(id)?.description || "",
      image: override.image || productsById.get(id)?.image || "",
      ...(override.badge ? { badge: override.badge } : {}),
    });
  });
  return [...productsById.values()];
}

async function listAllAuthUsers(users, maxUsers = 500) {
  const allUsers = [];
  let cursor = null;
  while (allUsers.length < maxUsers) {
    const queries = [
      Query.limit(100),
      ...(cursor ? [Query.cursorAfter(cursor)] : []),
    ];
    const page = await users.list({ queries });
    allUsers.push(...page.users);
    if (page.users.length < 100) break;
    cursor = page.users[page.users.length - 1].$id;
  }
  return allUsers;
}

function toIstDate(value) {
  if (!value) return "";
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return "";
  return new Intl.DateTimeFormat("en-CA", {
    timeZone: "Asia/Kolkata",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).format(date);
}

async function adminDashboardHandler(context) {
  await requireAdmin(context);
  const { tablesDB, databaseId } = context;
  const [orders, products, profiles, adminRequests] = await Promise.all([
    loadOrders(tablesDB, databaseId, 200),
    loadProducts(tablesDB, databaseId),
    listAllRows(tablesDB, databaseId, COLLECTIONS.users),
    listAllRows(tablesDB, databaseId, COLLECTIONS.adminAccessRequests).catch(() => []),
  ]);

  const today = getLocalDate();
  const statusBreakdown = {};
  const productTotals = new Map();
  let totalRevenue = 0;
  let collectedRevenue = 0;
  let pendingPayments = 0;
  let todayOrders = 0;
  let todayRevenue = 0;

  orders.forEach((order) => {
    const status = order.status || "pending_confirmation";
    statusBreakdown[status] = (statusBreakdown[status] || 0) + 1;

    const orderDate = toIstDate(order.createdAt);
    const isCancelled = status === "cancelled";
    const orderTotal = Number(order.total || 0);

    if (orderDate === today) {
      todayOrders += 1;
      if (!isCancelled) todayRevenue += orderTotal;
    }

    if (!isCancelled) {
      totalRevenue += orderTotal;
      if (order.paymentStatus === "collected") {
        collectedRevenue += orderTotal;
      } else {
        pendingPayments += 1;
      }
      (order.items || []).forEach((item) => {
        const key = item.id || item.name || "cut";
        const quantity = Number(item.quantity || 1);
        const lineRevenue = Number(item.lineTotal ?? Number(item.price || 0) * quantity);
        const current = productTotals.get(key) || {
          id: key,
          name: item.name || "Product",
          category: item.category || "",
          quantity: 0,
          revenue: 0,
        };
        current.quantity += quantity;
        current.revenue += lineRevenue;
        productTotals.set(key, current);
      });
    }
  });

  const topProducts = [...productTotals.values()]
    .sort((left, right) => right.quantity - left.quantity || right.revenue - left.revenue)
    .slice(0, 5);

  return {
    metrics: {
      recentOrders: orders.length,
      openOrders: orders.filter((order) => !["delivered", "completed", "cancelled"].includes(order.status)).length,
      products: products.length,
      customers: profiles.filter((profile) => profile.role !== "admin").length,
      totalRevenue: Math.round(totalRevenue * 100) / 100,
      collectedRevenue: Math.round(collectedRevenue * 100) / 100,
      pendingPayments,
      todayOrders,
      todayRevenue: Math.round(todayRevenue * 100) / 100,
      pendingAdminRequests: adminRequests.filter((request) => (request.status || "pending") === "pending").length,
    },
    statusBreakdown,
    topProducts,
    recentOrders: orders.slice(0, 10),
  };
}

async function adminListOrdersHandler(context) {
  await requireAdmin(context);
  const { data = {}, tablesDB, databaseId } = context;
  const requestedLimit = Number(data.limit);
  const limit = Number.isSafeInteger(requestedLimit) && requestedLimit > 0
    ? Math.min(requestedLimit, 200)
    : 100;
  const [orders, profiles] = await Promise.all([
    loadOrders(tablesDB, databaseId, limit),
    listAllRows(tablesDB, databaseId, COLLECTIONS.users),
  ]);
  const phoneByUid = new Map(profiles.map((profile) => [profile.uid || profile.$id, profile.phoneNumber || ""]));
  return {
    orders: orders.map((order) => ({
      ...order,
      phone: order.phone || phoneByUid.get(order.uid) || "",
    })),
  };
}

async function adminListProductsHandler(context) {
  await requireAdmin(context);
  const { tablesDB, databaseId } = context;
  return { products: await loadProducts(tablesDB, databaseId) };
}

async function adminUpdateProductHandler(context) {
  await requireAdmin(context);
  const { data = {}, tablesDB, databaseId } = context;
  const product = data.product;
  if (!product || typeof product.id !== "string" || !/^[a-z0-9][a-z0-9_-]{0,35}$/.test(product.id)) {
    throw new FunctionError("invalid-argument", "Enter a valid product ID (up to 36 lowercase characters).");
  }
  if (typeof product.name !== "string" || !product.name.trim() || product.name.trim().length > 100) {
    throw new FunctionError("invalid-argument", "Product name must be between 1 and 100 characters.");
  }
  if (!productCategories.includes(product.category)) {
    throw new FunctionError("invalid-argument", "Choose a valid product category.");
  }
  if (typeof product.weight !== "string" || !product.weight.trim() || product.weight.trim().length > 20) {
    throw new FunctionError("invalid-argument", "Enter a valid product weight.");
  }
  if (typeof product.price !== "number" || !Number.isFinite(product.price) || product.price <= 0 || product.price > 10000000) {
    throw new FunctionError("invalid-argument", "Enter a valid product price.");
  }
  if (product.originalPrice !== undefined && product.originalPrice !== null
    && (typeof product.originalPrice !== "number" || !Number.isFinite(product.originalPrice)
      || product.originalPrice <= product.price || product.originalPrice > 10000000)) {
    throw new FunctionError("invalid-argument", "Enter a valid original price or leave it empty.");
  }
  if (typeof product.description !== "string" || !product.description.trim() || product.description.trim().length > 500) {
    throw new FunctionError("invalid-argument", "Product description must be between 1 and 500 characters.");
  }
  if (typeof product.image !== "string" || product.image.length > 500) {
    throw new FunctionError("invalid-argument", "Enter a valid product image URL.");
  }
  let imageUrl;
  try {
    imageUrl = new URL(product.image);
  } catch {
    throw new FunctionError("invalid-argument", "Enter a valid product image URL.");
  }
  if (imageUrl.protocol !== "https:") {
    throw new FunctionError("invalid-argument", "Product images must use HTTPS.");
  }
  if (product.badge !== undefined && (typeof product.badge !== "string" || product.badge.length > 40)) {
    throw new FunctionError("invalid-argument", "Product badge must be 40 characters or fewer.");
  }

  const savedData = {
    productId: product.id,
    name: product.name.trim(),
    category: product.category,
    weight: product.weight.trim(),
    price: product.price,
    originalPrice: product.originalPrice || null,
    image: imageUrl.href,
    description: product.description.trim(),
    badge: product.badge?.trim() || "",
    deleted: false,
  };

  const existing = await getRowOrNull(tablesDB, databaseId, COLLECTIONS.catalogProducts, product.id);
  if (existing) {
    await tablesDB.updateRow({
      databaseId,
      tableId: COLLECTIONS.catalogProducts,
      rowId: product.id,
      data: savedData,
    });
  } else {
    await tablesDB.createRow({
      databaseId,
      tableId: COLLECTIONS.catalogProducts,
      rowId: product.id,
      data: savedData,
    });
  }

  const savedProduct = {
    id: product.id,
    name: savedData.name,
    category: savedData.category,
    weight: savedData.weight,
    price: savedData.price,
    image: savedData.image,
    description: savedData.description,
    ...(savedData.originalPrice ? { originalPrice: savedData.originalPrice } : {}),
    ...(savedData.badge ? { badge: savedData.badge } : {}),
  };
  return { product: savedProduct };
}

async function adminDeleteProductHandler(context) {
  await requireAdmin(context);
  const { data = {}, tablesDB, databaseId } = context;
  const productId = data.productId;
  if (typeof productId !== "string" || !/^[a-z0-9][a-z0-9_-]{0,35}$/.test(productId)) {
    throw new FunctionError("invalid-argument", "Choose a valid product.");
  }
  const existing = await getRowOrNull(tablesDB, databaseId, COLLECTIONS.catalogProducts, productId);
  if (defaultProducts.some((product) => product.id === productId)) {
    if (existing) {
      await tablesDB.updateRow({
        databaseId,
        tableId: COLLECTIONS.catalogProducts,
        rowId: productId,
        data: { deleted: true },
      });
    } else {
      await tablesDB.createRow({
        databaseId,
        tableId: COLLECTIONS.catalogProducts,
        rowId: productId,
        data: { productId, deleted: true },
      });
    }
  } else if (existing) {
    await tablesDB.deleteRow({
      databaseId,
      tableId: COLLECTIONS.catalogProducts,
      rowId: productId,
    });
  }
  return { productId };
}

async function adminListCustomersHandler(context) {
  await requireAdmin(context);
  const { data = {}, tablesDB, databaseId, users } = context;
  const requestedLimit = Number(data.limit);
  const limit = Number.isSafeInteger(requestedLimit) && requestedLimit > 0
    ? Math.min(requestedLimit, 100)
    : 100;

  const [authUsers, profiles, allAddresses, allOrders] = await Promise.all([
    listAllAuthUsers(users, limit),
    listAllRows(tablesDB, databaseId, COLLECTIONS.users),
    listAllRows(tablesDB, databaseId, COLLECTIONS.addresses),
    listAllRows(tablesDB, databaseId, COLLECTIONS.orders),
  ]);

  const profileByUid = new Map(profiles.map((profile) => [profile.uid || profile.$id, profile]));
  const addressesByUid = new Map();
  allAddresses.forEach((address) => {
    const list = addressesByUid.get(address.uid) || [];
    list.push({ ...address, id: address.$id });
    addressesByUid.set(address.uid, list);
  });

  const completedOrdersByUid = new Map();
  const phoneFromOrderByUid = new Map();
  allOrders.forEach((order) => {
    if (order.uid) {
      if (order.phone) phoneFromOrderByUid.set(order.uid, order.phone);
      if (order.status === "completed") {
        completedOrdersByUid.set(order.uid, (completedOrdersByUid.get(order.uid) || 0) + 1);
      }
    }
  });

  const rewardTiers = [30, 20, 10];
  const customerUsers = authUsers.filter((user) => {
    const profile = profileByUid.get(user.$id);
    const isLabelAdmin = Array.isArray(user.labels) && user.labels.includes("admin");
    return !isLabelAdmin && profile?.role !== "admin";
  });

  return {
    customers: customerUsers.map((user) => {
      const profile = profileByUid.get(user.$id);
      const addresses = (addressesByUid.get(user.$id) || [])
        .sort((left, right) => Number(right.createdAt || 0) - Number(left.createdAt || 0));
      const primaryAddress = addresses.find((address) => address.label) || addresses[0];
      const completedOrders = completedOrdersByUid.get(user.$id) || 0;
      const nextRewardPercent = rewardTiers[Math.min(completedOrders, rewardTiers.length)] || 0;
      return {
        uid: user.$id,
        email: user.email || profile?.email || "",
        displayName: user.name || profile?.name || "",
        phoneNumber: user.phone || profile?.phoneNumber || phoneFromOrderByUid.get(user.$id) || primaryAddress?.phone || "",
        disabled: user.status === false,
        createdAt: user.registration || profile?.createdAt || "",
        lastSignInAt: user.accessedAt || "",
        addresses,
        primaryAddress: primaryAddress ? {
          recipient: primaryAddress.recipient || "",
          phone: primaryAddress.phone || "",
          line1: primaryAddress.line1 || "",
          line2: primaryAddress.line2 || "",
          city: primaryAddress.city || "",
          state: primaryAddress.state || "",
          postalCode: primaryAddress.postalCode || "",
          label: primaryAddress.label || "",
        } : null,
        completedOrders,
        nextRewardPercent,
        pendingReward: nextRewardPercent > 0 ? `${nextRewardPercent}% off` : "Reward complete",
      };
    }),
    nextPageToken: null,
  };
}

async function adminSavePersonalDiscountHandler(context) {
  await requireAdmin(context);
  const { data = {}, tablesDB, databaseId } = context;
  const discount = data.discount;
  const requestedDiscountId = typeof discount?.discountId === "string" ? discount.discountId : "";
  const customerUid = discount?.customerUid;
  const discountType = discount?.discountType === "fixed" ? "fixed" : "percentage";
  const discountValue = Number(discount?.discountValue ?? discount?.percent);
  const title = typeof discount?.title === "string" ? discount.title.trim() : "";
  const description = typeof discount?.description === "string" ? discount.description.trim() : "";
  const minimumOrderAmount = Number(discount?.minimumOrderAmount || 0);
  const maximumDiscountAmount = Number(discount?.maximumDiscountAmount || 0);
  const startsAt = discount?.startsAt === undefined || discount.startsAt === null ? "" : discount.startsAt;
  const expiresAt = discount?.expiresAt === undefined || discount.expiresAt === null ? "" : discount.expiresAt;

  if (typeof customerUid !== "string" || !/^[A-Za-z0-9_.-]{1,64}$/.test(customerUid)) {
    throw new FunctionError("invalid-argument", "Choose a valid customer.");
  }
  if (requestedDiscountId && !/^[A-Za-z0-9_.-]{1,36}$/.test(requestedDiscountId)) {
    throw new FunctionError("invalid-argument", "Choose a valid personal discount.");
  }
  if (!Number.isFinite(discountValue)
    || (discountType === "percentage" && (discountValue < 1 || discountValue > 90))
    || (discountType === "fixed" && (discountValue < 1 || discountValue > 10000000))) {
    throw new FunctionError("invalid-argument", "Enter a valid discount value.");
  }
  if (!title || title.length > 80) {
    throw new FunctionError("invalid-argument", "Discount title must be between 1 and 80 characters.");
  }
  if (description.length > 500) {
    throw new FunctionError("invalid-argument", "Discount description must be 500 characters or fewer.");
  }
  if (!Number.isFinite(minimumOrderAmount) || minimumOrderAmount < 0 || minimumOrderAmount > 10000000
    || !Number.isFinite(maximumDiscountAmount) || maximumDiscountAmount < 0 || maximumDiscountAmount > 10000000) {
    throw new FunctionError("invalid-argument", "Enter valid minimum and maximum discount amounts.");
  }
  if (typeof startsAt !== "string" || (startsAt && !isValidDateOnly(startsAt))) {
    throw new FunctionError("invalid-argument", "Enter a valid discount start date.");
  }
  if (typeof expiresAt !== "string" || (expiresAt && !isValidDateOnly(expiresAt))) {
    throw new FunctionError("invalid-argument", "Enter a valid discount expiration date.");
  }
  if (startsAt && expiresAt && expiresAt < startsAt) {
    throw new FunctionError("invalid-argument", "Expiry date must be on or after the start date.");
  }
  if (typeof discount.active !== "boolean") {
    throw new FunctionError("invalid-argument", "Choose whether the personal discount is active.");
  }

  const profile = await getRowOrNull(tablesDB, databaseId, COLLECTIONS.users, customerUid);
  if (!profile || profile.role === "admin") {
    throw new FunctionError("not-found", "Choose an existing customer account.");
  }

  const discountId = requestedDiscountId || ID.unique();
  const currentDiscount = requestedDiscountId
    ? await getRowOrNull(tablesDB, databaseId, COLLECTIONS.personalDiscounts, discountId)
    : null;

  if (currentDiscount && currentDiscount.customerUid !== customerUid) {
    throw new FunctionError("permission-denied", "This personal discount belongs to a different customer.");
  }

  const now = new Date().toISOString();
  const consumed = Boolean(currentDiscount?.consumedByOrderId);
  const startsInFuture = startsAt && startsAt > getLocalDate();
  const expired = expiresAt && expiresAt < getLocalDate();
  const currentStatus = consumed
    ? "used"
    : expired
      ? "expired"
      : startsInFuture || !discount.active
        ? "inactive"
        : "active";

  const value = {
    customerUid,
    discountId,
    discountType,
    discountValue,
    percent: discountType === "percentage" ? discountValue : 0,
    title: title || (discountType === "percentage"
      ? `${discountValue}% special discount`
      : `₹${discountValue} special discount`),
    description,
    minimumOrderAmount,
    maximumDiscountAmount,
    startsAt,
    expiresAt,
    active: consumed ? currentDiscount.active === true : discount.active,
    status: currentStatus,
    deleted: Boolean(currentDiscount?.deleted),
    assignedAt: currentDiscount?.assignedAt || now,
    updatedAt: now,
    ...(currentDiscount?.consumedByOrderId
      ? { consumedByOrderId: currentDiscount.consumedByOrderId, consumedAt: currentDiscount.consumedAt || "" }
      : {}),
    ...(currentDiscount?.reservedByOrderId
      ? { reservedByOrderId: currentDiscount.reservedByOrderId, reservedAt: currentDiscount.reservedAt || "" }
      : {}),
  };

  const permissions = [
    Permission.read(Role.user(customerUid)),
    Permission.read(Role.label("admin")),
  ];

  if (currentDiscount) {
    await tablesDB.updateRow({
      databaseId,
      tableId: COLLECTIONS.personalDiscounts,
      rowId: discountId,
      data: value,
      permissions,
    });
  } else {
    await tablesDB.createRow({
      databaseId,
      tableId: COLLECTIONS.personalDiscounts,
      rowId: discountId,
      data: value,
      permissions,
    });
  }

  return {
    discountId,
    customerUid,
    discountType,
    discountValue,
    percent: value.percent,
    title: value.title,
    description,
    minimumOrderAmount,
    maximumDiscountAmount,
    startsAt,
    expiresAt,
    active: value.active,
    status: currentStatus,
    assignedAt: value.assignedAt,
  };
}

async function adminDeletePersonalDiscountHandler(context) {
  await requireAdmin(context);
  const { data = {}, tablesDB, databaseId } = context;
  const discountId = data.discountId || data.customerUid;
  if (typeof discountId !== "string" || !/^[A-Za-z0-9_.-]{1,36}$/.test(discountId)) {
    throw new FunctionError("invalid-argument", "Choose a valid personal discount.");
  }
  const discount = await getRowOrNull(tablesDB, databaseId, COLLECTIONS.personalDiscounts, discountId);
  if (!discount) return { discountId };
  if (discount.reservedByOrderId) {
    throw new FunctionError("failed-precondition", "This discount is attached to an active order and cannot be deleted yet.");
  }
  const now = new Date().toISOString();
  await tablesDB.updateRow({
    databaseId,
    tableId: COLLECTIONS.personalDiscounts,
    rowId: discountId,
    data: {
      active: false,
      status: discount.consumedByOrderId ? "used" : "inactive",
      deleted: true,
      deletedAt: now,
      updatedAt: now,
    },
  });
  return { discountId };
}

async function adminGrantAdminAccessHandler(context) {
  await requireAdmin(context);
  const { data = {}, tablesDB, databaseId, users } = context;
  const email = data.email;
  if (typeof email !== "string" || email.trim().length > 254
    || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email.trim())) {
    throw new FunctionError("invalid-argument", "Enter a valid Appwrite account email.");
  }

  const found = await users.list({ queries: [Query.equal("email", email.trim())] });
  const user = found.users[0];
  if (!user) {
    throw new FunctionError("not-found", "No Appwrite Auth account exists for that email. Create the account first.");
  }
  if (user.status === false) {
    throw new FunctionError("failed-precondition", "This Appwrite account is disabled. Enable it before granting admin access.");
  }

  const nextLabels = Array.from(new Set([...(user.labels || []), "admin"]));
  await users.updateLabels({ userId: user.$id, labels: nextLabels });

  const now = new Date().toISOString();
  const profileSnapshot = await getRowOrNull(tablesDB, databaseId, COLLECTIONS.users, user.$id);
  const alreadyAdmin = profileSnapshot?.role === "admin";
  const permissions = [
    Permission.read(Role.user(user.$id)),
    Permission.update(Role.user(user.$id)),
    Permission.read(Role.label("admin")),
    Permission.update(Role.label("admin")),
  ];
  const profileData = {
    uid: user.$id,
    name: user.name || "",
    email: user.email || email.trim(),
    phoneNumber: user.phone || "",
    role: "admin",
    updatedAt: now,
  };
  if (profileSnapshot) {
    await tablesDB.updateRow({
      databaseId,
      tableId: COLLECTIONS.users,
      rowId: user.$id,
      data: profileData,
      permissions,
    });
  } else {
    await tablesDB.createRow({
      databaseId,
      tableId: COLLECTIONS.users,
      rowId: user.$id,
      data: { ...profileData, rewardUsedCount: 0, restoredRewardIndices: [], createdAt: now },
      permissions,
    });
  }

  const requestSnapshot = await getRowOrNull(tablesDB, databaseId, COLLECTIONS.adminAccessRequests, user.$id);
  if (requestSnapshot) {
    await tablesDB.updateRow({
      databaseId,
      tableId: COLLECTIONS.adminAccessRequests,
      rowId: user.$id,
      data: { status: "approved" },
    });
  }

  return { uid: user.$id, email: user.email || email.trim(), alreadyAdmin };
}

async function adminRejectAdminRequestHandler(context) {
  await requireAdmin(context);
  const { data = {}, tablesDB, databaseId } = context;
  const uid = typeof data.uid === "string" ? data.uid.trim() : "";
  if (!uid || !/^[A-Za-z0-9_.-]{1,64}$/.test(uid)) {
    throw new FunctionError("invalid-argument", "Choose a valid admin access request.");
  }
  const existing = await getRowOrNull(tablesDB, databaseId, COLLECTIONS.adminAccessRequests, uid);
  if (!existing) {
    throw new FunctionError("not-found", "Admin access request could not be found.");
  }
  await tablesDB.updateRow({
    databaseId,
    tableId: COLLECTIONS.adminAccessRequests,
    rowId: uid,
    data: { status: "rejected" },
  });
  return { uid, status: "rejected" };
}

async function adminToggleCustomerStatusHandler(context) {
  await requireAdmin(context);
  const { data = {}, tablesDB, databaseId, users } = context;
  const uid = typeof data.uid === "string" ? data.uid.trim() : "";
  const disabled = Boolean(data.disabled);
  if (!uid || !/^[A-Za-z0-9_.-]{1,64}$/.test(uid)) {
    throw new FunctionError("invalid-argument", "Choose a valid customer account.");
  }

  const targetUser = await users.get({ userId: uid });
  const profile = await getRowOrNull(tablesDB, databaseId, COLLECTIONS.users, uid);
  const isTargetAdmin = (Array.isArray(targetUser?.labels) && targetUser.labels.includes("admin"))
    || profile?.role === "admin";
  if (isTargetAdmin) {
    throw new FunctionError("permission-denied", "Administrator accounts cannot be disabled from customer management.");
  }

  await users.updateStatus({ userId: uid, status: !disabled });
  return { uid, disabled };
}

async function adminGetOrderAuditHandler(context) {
  await requireAdmin(context);
  const { data = {}, tablesDB, databaseId } = context;
  const orderId = typeof data.orderId === "string" ? data.orderId.trim() : "";
  if (!orderId || !/^[A-Za-z0-9_.-]{1,128}$/.test(orderId)) {
    throw new FunctionError("invalid-argument", "Choose a valid order.");
  }
  const response = await tablesDB.listRows({
    databaseId,
    tableId: COLLECTIONS.orderStatusAudit,
    queries: [Query.equal("orderId", orderId), Query.limit(100)],
  });
  const history = [...response.rows].sort((left, right) =>
    String(right.changedAt || "").localeCompare(String(left.changedAt || "")),
  );
  return { orderId, history };
}

module.exports = {
  adminDashboardHandler,
  adminDeletePersonalDiscountHandler,
  adminDeleteProductHandler,
  adminGetOrderAuditHandler,
  adminGrantAdminAccessHandler,
  adminListCustomersHandler,
  adminListOrdersHandler,
  adminListProductsHandler,
  adminRejectAdminRequestHandler,
  adminSavePersonalDiscountHandler,
  adminToggleCustomerStatusHandler,
  adminUpdateProductHandler,
};
