const { Client, Permission, Query, Role, TablesDB, Users } = require("node-appwrite");

const endpoint = process.env.APPWRITE_ENDPOINT || process.env.VITE_APPWRITE_ENDPOINT || "https://cloud.appwrite.io/v1";
const projectId = process.env.APPWRITE_PROJECT_ID || process.env.VITE_APPWRITE_PROJECT_ID;
const apiKey = process.env.APPWRITE_API_KEY;
const databaseId = process.env.APPWRITE_DATABASE_ID || process.env.VITE_APPWRITE_DATABASE_ID || "mekala_store";
const identifier = process.argv[2];

if (!projectId || !apiKey) {
  throw new Error("Set APPWRITE_PROJECT_ID and APPWRITE_API_KEY before assigning an administrator role.");
}
if (!identifier) {
  throw new Error("Usage: npm run admin:role -- <account-email-or-userId>");
}

const client = new Client()
  .setEndpoint(endpoint)
  .setProject(projectId)
  .setKey(apiKey);

const users = new Users(client);
const tablesDB = new TablesDB(client);

async function assignAdminRole() {
  let user;
  if (identifier.includes("@")) {
    const result = await users.list({ queries: [Query.equal("email", identifier.trim())] });
    user = result.users[0];
    if (!user) throw new Error(`No Appwrite user found with email "${identifier}".`);
  } else {
    user = await users.get({ userId: identifier.trim() });
  }

  const nextLabels = Array.from(new Set([...(user.labels || []), "admin"]));
  await users.updateLabels({ userId: user.$id, labels: nextLabels });

  const now = new Date().toISOString();
  const payload = {
    uid: user.$id,
    name: user.name || "",
    email: user.email || "",
    phoneNumber: user.phone || "",
    role: "admin",
    updatedAt: now,
  };
  const permissions = [
    Permission.read(Role.user(user.$id)),
    Permission.update(Role.user(user.$id)),
    Permission.read(Role.label("admin")),
    Permission.update(Role.label("admin")),
  ];

  try {
    await tablesDB.getRow({
      databaseId,
      tableId: "users",
      rowId: user.$id,
    });
    await tablesDB.updateRow({
      databaseId,
      tableId: "users",
      rowId: user.$id,
      data: payload,
      permissions,
    });
  } catch (error) {
    if (error?.code !== 404) throw error;
    await tablesDB.createRow({
      databaseId,
      tableId: "users",
      rowId: user.$id,
      data: { ...payload, rewardUsedCount: 0, restoredRewardIndices: [], createdAt: now },
      permissions,
    });
  }

  console.log(`Administrator role and "admin" label assigned to ${user.email || user.$id}.`);
}

assignAdminRole().catch((error) => {
  console.error(`Could not assign administrator access: ${error.message}`);
  process.exitCode = 1;
});
