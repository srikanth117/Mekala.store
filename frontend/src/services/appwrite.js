import {
  Account,
  Channel,
  Client,
  ExecutionMethod,
  Functions,
  ID,
  Permission,
  Query,
  Realtime,
  Role,
  TablesDB,
} from "appwrite";

const env = import.meta.env;

export const appwriteConfig = {
  endpoint: (env.VITE_APPWRITE_ENDPOINT || "https://cloud.appwrite.io/v1").trim(),
  projectId: (env.VITE_APPWRITE_PROJECT_ID || "").trim(),
  databaseId: (env.VITE_APPWRITE_DATABASE_ID || "mekala_store").trim(),
  functionId: (env.VITE_APPWRITE_FUNCTION_ID || "store-api").trim(),
  pushProviderId: (env.VITE_APPWRITE_PUSH_PROVIDER_ID || "").trim(),
  vapidKey: (env.VITE_APPWRITE_VAPID_KEY || "").trim(),
};

export const COLLECTIONS = {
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
  adminData: "admin_data",
};

export const appwriteConfigured = Boolean(
  appwriteConfig.endpoint && appwriteConfig.projectId,
);

export const AUTH_CHANGED_EVENT = "mekala-appwrite-auth-changed";

let clientInstance = null;
let accountInstance = null;
let tablesDBInstance = null;
let functionsInstance = null;
let realtimeInstance = null;

export function requireAppwriteConfig() {
  if (!appwriteConfigured) {
    throw new Error("Appwrite is not configured. Add VITE_APPWRITE_ENDPOINT and VITE_APPWRITE_PROJECT_ID to frontend/.env.local.");
  }
  return appwriteConfig;
}

export function getAppwriteClient() {
  const config = requireAppwriteConfig();
  if (!clientInstance) {
    clientInstance = new Client()
      .setEndpoint(config.endpoint)
      .setProject(config.projectId);
  }
  return clientInstance;
}

export function getAppwriteAccount() {
  if (!accountInstance) {
    accountInstance = new Account(getAppwriteClient());
  }
  return accountInstance;
}

export function getAppwriteTablesDB() {
  if (!tablesDBInstance) {
    tablesDBInstance = new TablesDB(getAppwriteClient());
  }
  return tablesDBInstance;
}

export function getAppwriteFunctions() {
  if (!functionsInstance) {
    functionsInstance = new Functions(getAppwriteClient());
  }
  return functionsInstance;
}

export function getAppwriteRealtime() {
  if (!realtimeInstance) {
    realtimeInstance = new Realtime(getAppwriteClient());
  }
  return realtimeInstance;
}

export function tableRowsChannel(tableId, rowId) {
  const builder = Channel.tablesdb(appwriteConfig.databaseId).table(tableId);
  return rowId ? builder.row(rowId) : builder.row();
}

export function normalizeAppwriteUser(user) {
  if (!user || !user.$id) return null;
  return {
    ...user,
    uid: user.$id,
    displayName: user.name || "",
    phoneNumber: user.phone || "",
  };
}

export function notifyAuthChanged(user) {
  if (typeof window === "undefined") return;
  window.dispatchEvent(new CustomEvent(AUTH_CHANGED_EVENT, { detail: normalizeAppwriteUser(user) }));
}

export function subscribeChannels(channels, callback, onError) {
  let closed = false;
  let subscription = null;
  const realtime = getAppwriteRealtime();
  const errorHandler = (err) => {
    if (!closed && onError) onError(err);
  };
  realtime.onError(errorHandler);
  realtime
    .subscribe(channels, (event) => {
      if (!closed) callback(event);
    })
    .then((sub) => {
      if (closed) {
        sub.unsubscribe().catch(() => {});
      } else {
        subscription = sub;
      }
    })
    .catch((err) => {
      if (!closed && onError) onError(err);
    });

  return () => {
    closed = true;
    if (subscription) {
      subscription.unsubscribe().catch(() => {});
    }
  };
}

export async function executeStoreFunction(actionPath, payload = {}) {
  const config = requireAppwriteConfig();
  const functions = getAppwriteFunctions();
  const normalizedPath = `/${String(actionPath).replace(/^\/+/, "")}`;

  let execution;
  try {
    execution = await functions.createExecution({
      functionId: config.functionId,
      body: JSON.stringify(payload),
      async: false,
      xpath: normalizedPath,
      method: ExecutionMethod.POST,
    });
  } catch (error) {
    const err = new Error(error?.message || "Could not reach the Appwrite Function service.");
    if (error?.code === 404 || error?.type === "function_not_found") err.code = "not-found";
    else if (error?.code === 401 || error?.type === "user_unauthorized") err.code = "unauthenticated";
    else err.code = "unavailable";
    throw err;
  }

  let parsed = null;
  if (execution?.responseBody) {
    try {
      parsed = JSON.parse(execution.responseBody);
    } catch {
      parsed = null;
    }
  }

  if (execution?.status === "failed" || (execution?.responseStatusCode && execution.responseStatusCode >= 400) || parsed?.ok === false) {
    const err = new Error(parsed?.message || execution?.errors || "Appwrite Function execution failed.");
    err.code = parsed?.code || (execution?.responseStatusCode === 404 ? "not-found" : execution?.responseStatusCode === 403 ? "permission-denied" : execution?.responseStatusCode === 401 ? "unauthenticated" : "internal");
    throw err;
  }

  return parsed?.data ?? parsed;
}

export { ID, Permission, Query, Role };
