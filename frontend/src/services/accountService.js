import {
  COLLECTIONS,
  ID,
  Permission,
  Query,
  Role,
  appwriteConfig,
  getAppwriteTablesDB,
} from "./appwrite.js";
import { getCurrentUser } from "./authService.js";

export function getAddressErrorMessage(error, action) {
  const errorMessage = error?.message || "";
  if (error?.code === 401 || error?.code === 403 || /permission|unauthorized/i.test(errorMessage)) {
    const operation = action === "load" ? "load" : action === "remove" ? "remove" : "save";
    return `Appwrite denied permission to ${operation} saved addresses. Confirm you are signed in and the addresses table permissions are configured.`;
  }
  return errorMessage || "Could not access your saved addresses.";
}

async function assertCurrentUser(uid) {
  const current = await getCurrentUser();
  if (!uid || current?.uid !== uid) {
    throw new Error("Sign in to access your account details.");
  }
}

export async function getSavedAddresses(uid) {
  await assertCurrentUser(uid);
  const response = await getAppwriteTablesDB().listRows({
    databaseId: appwriteConfig.databaseId,
    tableId: COLLECTIONS.addresses,
    queries: [Query.equal("uid", uid), Query.orderDesc("createdAt"), Query.limit(100)],
  });
  return response.rows.map((row) => ({ ...row, id: row.$id }));
}

export async function createSavedAddress(uid, address) {
  await assertCurrentUser(uid);
  const savedAddress = {
    uid,
    label: address.label.trim(),
    recipient: address.recipient.trim(),
    phone: address.phone.trim(),
    line1: address.line1.trim(),
    line2: (address.line2 || "").trim(),
    city: address.city.trim(),
    state: (address.state || "").trim(),
    postalCode: address.postalCode.trim(),
    createdAt: Date.now(),
  };
  const created = await getAppwriteTablesDB().createRow({
    databaseId: appwriteConfig.databaseId,
    tableId: COLLECTIONS.addresses,
    rowId: ID.unique(),
    data: savedAddress,
    permissions: [
      Permission.read(Role.user(uid)),
      Permission.update(Role.user(uid)),
      Permission.delete(Role.user(uid)),
      Permission.read(Role.label("admin")),
    ],
  });
  return { ...created, id: created.$id };
}

export async function deleteSavedAddress(uid, addressId) {
  await assertCurrentUser(uid);
  await getAppwriteTablesDB().deleteRow({
    databaseId: appwriteConfig.databaseId,
    tableId: COLLECTIONS.addresses,
    rowId: addressId,
  });
}
