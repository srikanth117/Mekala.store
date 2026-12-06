const { COLLECTIONS, FunctionError } = require("./appwriteClient");

async function requireAdmin(context) {
  const { auth, tablesDB, databaseId } = context;
  if (!auth?.uid) {
    throw new FunctionError("unauthenticated", "Sign in to continue.");
  }
  if (Array.isArray(auth.token?.labels) && auth.token.labels.includes("admin")) {
    return auth;
  }

  let profile;
  try {
    profile = await tablesDB.getRow({
      databaseId,
      tableId: COLLECTIONS.users,
      rowId: auth.uid,
    });
  } catch (error) {
    if (error?.code === 404) {
      throw new FunctionError("permission-denied", "This account does not have administrator access.");
    }
    throw new FunctionError(
      "internal",
      "Appwrite could not verify the administrator profile. Confirm the function API scopes include databases.read, tables.read, and rows.read.",
    );
  }
  if (profile?.role !== "admin") {
    throw new FunctionError("permission-denied", "This account does not have administrator access.");
  }
  return auth;
}

async function verifyAdminHandler(context) {
  const auth = await requireAdmin(context);
  return { isAdmin: true, uid: auth.uid };
}

module.exports = {
  requireAdmin,
  verifyAdminHandler,
};
