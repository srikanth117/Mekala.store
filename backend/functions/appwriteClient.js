const { Client, ID, Messaging, Permission, Query, Role, TablesDB, Users } = require("node-appwrite");

const DATABASE_ID = process.env.APPWRITE_DATABASE_ID || "mekala_store";

const COLLECTIONS = {
  users: "users",
  adminAccessRequests: "admin_access_requests",
  catalogProducts: "catalog_products",
  addresses: "addresses",
  carts: "carts",
  orders: "orders",
  orderStatusAudit: "order_status_audit",
  personalDiscounts: "personal_discounts",
  discountRedemptions: "discount_redemptions",
  rewardRedemptions: "reward_redemptions",
  rewardHistory: "reward_history",
  notificationTargets: "notification_targets",
};

const STATUS_BY_CODE = {
  "invalid-argument": 400,
  unauthenticated: 401,
  "permission-denied": 403,
  "not-found": 404,
  "already-exists": 409,
  "failed-precondition": 412,
  unimplemented: 501,
  unavailable: 503,
  internal: 500,
};

class FunctionError extends Error {
  constructor(code, message) {
    super(message);
    this.name = "FunctionError";
    this.code = code;
    this.statusCode = STATUS_BY_CODE[code] || 500;
  }
}

function getHeader(req, name) {
  const headers = req?.headers || {};
  const target = name.toLowerCase();
  for (const [key, value] of Object.entries(headers)) {
    if (key.toLowerCase() === target) return value;
  }
  return "";
}

function createServerServices(req = null) {
  const endpoint = process.env.APPWRITE_FUNCTION_API_ENDPOINT
    || process.env.APPWRITE_FUNCTION_ENDPOINT
    || process.env.APPWRITE_ENDPOINT
    || "https://cloud.appwrite.io/v1";
  const projectId = process.env.APPWRITE_FUNCTION_PROJECT_ID
    || process.env.APPWRITE_PROJECT_ID
    || "";
  const apiKey = getHeader(req, "x-appwrite-key")
    || process.env.APPWRITE_API_KEY
    || process.env.APPWRITE_FUNCTION_API_KEY
    || "";

  const client = new Client()
    .setEndpoint(endpoint)
    .setProject(projectId)
    .setKey(apiKey);

  return {
    client,
    databaseId: DATABASE_ID,
    tablesDB: new TablesDB(client),
    users: new Users(client),
    messaging: new Messaging(client),
  };
}

async function resolveAuthFromRequest(req, usersService) {
  const userId = String(getHeader(req, "x-appwrite-user-id") || "").trim();
  if (!userId) return null;
  const user = await usersService.get({ userId });
  return {
    uid: user.$id,
    user,
    token: {
      email: user.email || "",
      phone_number: user.phone || "",
      name: user.name || "",
      labels: Array.isArray(user.labels) ? user.labels : [],
    },
  };
}

function deserializeOrder(doc) {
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

async function listAllRows(tablesDB, databaseId, tableId, baseQueries = [], maxPages = 20) {
  const rows = [];
  let cursor = null;
  for (let page = 0; page < maxPages; page += 1) {
    const queries = [
      ...baseQueries,
      Query.limit(100),
      ...(cursor ? [Query.cursorAfter(cursor)] : []),
    ];
    const response = await tablesDB.listRows({
      databaseId,
      tableId,
      queries,
    });
    rows.push(...response.rows);
    if (response.rows.length < 100) break;
    cursor = response.rows[response.rows.length - 1].$id;
  }
  return rows;
}

module.exports = {
  COLLECTIONS,
  DATABASE_ID,
  FunctionError,
  ID,
  Permission,
  Query,
  Role,
  createServerServices,
  deserializeOrder,
  getHeader,
  listAllRows,
  resolveAuthFromRequest,
};
