import {
  AUTH_CHANGED_EVENT,
  COLLECTIONS,
  ID,
  Permission,
  Role,
  appwriteConfig,
  getAppwriteAccount,
  getAppwriteTablesDB,
  normalizeAppwriteUser,
  notifyAuthChanged,
  subscribeChannels,
} from "./appwrite.js";

async function clearExistingSession() {
  const account = getAppwriteAccount();
  try {
    await account.deleteSession({ sessionId: "current" });
  } catch {
    // No active session to clear.
  }
}

async function ensureUserProfile(user, fallbackName = "") {
  const tablesDB = getAppwriteTablesDB();
  const now = new Date().toISOString();
  const displayName = (user.name || fallbackName || "").trim();
  const permissions = [
    Permission.read(Role.user(user.$id)),
    Permission.update(Role.user(user.$id)),
    Permission.read(Role.label("admin")),
    Permission.update(Role.label("admin")),
  ];

  try {
    await tablesDB.getRow({
      databaseId: appwriteConfig.databaseId,
      tableId: COLLECTIONS.users,
      rowId: user.$id,
    });
    if (displayName) {
      await tablesDB.updateRow({
        databaseId: appwriteConfig.databaseId,
        tableId: COLLECTIONS.users,
        rowId: user.$id,
        data: {
          name: displayName,
          email: user.email || "",
          phoneNumber: user.phone || "",
          updatedAt: now,
        },
      });
    }
  } catch (error) {
    if (error?.code !== 404) throw error;
    await tablesDB.createRow({
      databaseId: appwriteConfig.databaseId,
      tableId: COLLECTIONS.users,
      rowId: user.$id,
      data: {
        uid: user.$id,
        name: displayName,
        email: user.email || "",
        phoneNumber: user.phone || "",
        role: "customer",
        rewardUsedCount: 0,
        restoredRewardIndices: [],
        createdAt: now,
        updatedAt: now,
      },
      permissions,
    });
  }
}

export async function getCurrentUser() {
  try {
    const user = await getAppwriteAccount().get();
    return normalizeAppwriteUser(user);
  } catch (error) {
    if (error?.code === 401 || error?.type === "general_unauthorized_scope" || error?.type === "user_unauthorized") {
      return null;
    }
    throw error;
  }
}

export async function signIn({ email, password }) {
  const account = getAppwriteAccount();
  await clearExistingSession();
  await account.createEmailPasswordSession({
    email: email.trim(),
    password,
  });
  const user = await account.get();
  const normalized = normalizeAppwriteUser(user);
  notifyAuthChanged(normalized);
  return { user: normalized };
}

export async function signUp({ name, email, password }) {
  const account = getAppwriteAccount();
  const displayName = name.trim();
  await clearExistingSession();
  await account.create({
    userId: ID.unique(),
    email: email.trim(),
    password,
    ...(displayName ? { name: displayName } : {}),
  });
  await account.createEmailPasswordSession({
    email: email.trim(),
    password,
  });
  const user = await account.get();
  await ensureUserProfile(user, displayName);
  const normalized = normalizeAppwriteUser(user);
  notifyAuthChanged(normalized);
  return { user: normalized };
}

export async function createAdminAccessRequest(user) {
  const current = await getCurrentUser();
  if (!user || current?.uid !== user.uid) {
    throw new Error("Sign in with the account submitting this request.");
  }
  const tablesDB = getAppwriteTablesDB();
  try {
    const existing = await tablesDB.getRow({
      databaseId: appwriteConfig.databaseId,
      tableId: COLLECTIONS.adminAccessRequests,
      rowId: user.uid,
    });
    if (existing) {
      throw new Error("An admin access request already exists for this account.");
    }
  } catch (error) {
    if (error?.code !== 404) throw error;
  }

  await tablesDB.createRow({
    databaseId: appwriteConfig.databaseId,
    tableId: COLLECTIONS.adminAccessRequests,
    rowId: user.uid,
    data: {
      uid: user.uid,
      name: user.displayName || user.name || "",
      email: user.email || "",
      status: "pending",
      createdAt: new Date().toISOString(),
    },
    permissions: [
      Permission.read(Role.user(user.uid)),
      Permission.read(Role.label("admin")),
    ],
  });
}

export async function requestPhoneOtp(phoneNumber) {
  const account = getAppwriteAccount();
  return account.createPhoneToken({
    userId: ID.unique(),
    phone: phoneNumber,
  });
}

export async function confirmPhoneOtp(tokenResult, code) {
  if (!tokenResult?.userId) {
    throw new Error("Request a new verification code before continuing.");
  }
  const account = getAppwriteAccount();
  await clearExistingSession();
  await account.createSession({
    userId: tokenResult.userId,
    secret: code.trim(),
  });
  const user = await account.get();
  await ensureUserProfile(user).catch(() => {});
  const normalized = normalizeAppwriteUser(user);
  notifyAuthChanged(normalized);
  return { user: normalized };
}

export function observeAuthState(onUserChanged, onError) {
  let active = true;

  const refreshUser = async () => {
    try {
      const user = await getCurrentUser();
      if (active) onUserChanged(user);
    } catch (error) {
      if (active && onError) onError(error);
    }
  };

  void refreshUser();

  const handleAuthEvent = (event) => {
    if (!active) return;
    if (event?.detail !== undefined) {
      onUserChanged(event.detail);
    } else {
      void refreshUser();
    }
  };

  if (typeof window !== "undefined") {
    window.addEventListener(AUTH_CHANGED_EVENT, handleAuthEvent);
  }

  let stopRealtime = () => {};
  try {
    stopRealtime = subscribeChannels("account", () => {
      void refreshUser();
    });
  } catch {
    // Realtime is optional if Appwrite config is missing.
  }

  return () => {
    active = false;
    if (typeof window !== "undefined") {
      window.removeEventListener(AUTH_CHANGED_EVENT, handleAuthEvent);
    }
    stopRealtime();
  };
}

export async function signOutCurrentUser() {
  await clearExistingSession();
  notifyAuthChanged(null);
}

export async function updateCurrentUserName(name) {
  const account = getAppwriteAccount();
  const current = await getCurrentUser();
  if (!current) throw new Error("Sign in to update your profile.");
  const displayName = name.trim();
  if (!displayName) throw new Error("Enter your name.");

  const updated = await account.updateName({ name: displayName });
  await ensureUserProfile(updated, displayName);
  const normalized = normalizeAppwriteUser(updated);
  notifyAuthChanged(normalized);
  return normalized;
}

const authErrorMessages = {
  user_invalid_credentials: "Email or password is incorrect.",
  user_invalid_token: "That code is invalid or expired. Request a new one.",
  user_token_expired: "That code has expired. Request a new one.",
  user_already_exists: "An account already exists with those details.",
  user_email_already_exists: "An account already exists with that email address.",
  user_phone_already_exists: "An account already exists with that phone number.",
  user_not_found: "No account was found with that email address.",
  user_blocked: "This account has been disabled.",
  user_password_reset_required: "Please reset your password before signing in.",
  general_rate_limit_exceeded: "Too many attempts. Please wait a while and try again.",
  general_argument_invalid: "Check your entered details and try again.",
  general_unauthorized_scope: "Sign in to continue.",
};

export function getAuthErrorMessage(error) {
  if (!error) return "Appwrite Authentication failed. Please try again.";
  return authErrorMessages[error.type]
    || authErrorMessages[error.code]
    || error.message
    || "Appwrite Authentication failed. Please try again.";
}
