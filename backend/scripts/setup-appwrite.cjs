const fs = require("node:fs");
const path = require("node:path");
const { Client, Query, TablesDBIndexType, Permission, Role, TablesDB } = require("node-appwrite");

const configPath = path.resolve(__dirname, "../../appwrite.json");
const config = JSON.parse(fs.readFileSync(configPath, "utf8"));

const endpoint = process.env.APPWRITE_ENDPOINT || process.env.VITE_APPWRITE_ENDPOINT || config.endpoint || "https://cloud.appwrite.io/v1";
const projectId = process.env.APPWRITE_PROJECT_ID || process.env.VITE_APPWRITE_PROJECT_ID || config.projectId;
const apiKey = process.env.APPWRITE_API_KEY;

if (!apiKey) {
  console.error("Set APPWRITE_API_KEY to a key created for the configured Appwrite project before running appwrite:setup.");
  process.exit(1);
}

const client = new Client()
  .setEndpoint(endpoint)
  .setProject(projectId)
  .setKey(apiKey);

const tablesDB = new TablesDB(client);

function parsePermissions(list = []) {
  return list.map((entry) => {
    const match = /^([a-z]+)\("([^"]+)"\)$/.exec(entry);
    if (!match) return entry;
    const [, action, roleSpec] = match;
    let role;
    if (roleSpec === "any") role = Role.any();
    else if (roleSpec === "users") role = Role.users();
    else if (roleSpec === "guests") role = Role.guests();
    else if (roleSpec.startsWith("label:")) role = Role.label(roleSpec.slice(6));
    else if (roleSpec.startsWith("user:")) role = Role.user(roleSpec.slice(5));
    else role = roleSpec;

    if (action === "read") return Permission.read(role);
    if (action === "create") return Permission.create(role);
    if (action === "update") return Permission.update(role);
    if (action === "delete") return Permission.delete(role);
    if (action === "write") return Permission.write(role);
    return entry;
  });
}

async function ensureDatabase(db) {
  try {
    await tablesDB.get({ databaseId: db.$id });
    console.log(`Database "${db.$id}" already exists.`);
  } catch (error) {
    if (error?.code !== 404) throw error;
    await tablesDB.create({ databaseId: db.$id, name: db.name, enabled: db.enabled !== false });
    console.log(`Created database "${db.$id}".`);
  }
}

async function ensureColumn(databaseId, tableId, attr) {
  try {
    await tablesDB.getColumn({ databaseId, tableId, key: attr.key });
    return;
  } catch (error) {
    if (error?.code !== 404) throw error;
  }

  const required = Boolean(attr.required);
  const xdefault = required ? undefined : attr.default;
  if (attr.type === "string") {
    await tablesDB.createStringColumn({
      databaseId,
      tableId,
      key: attr.key,
      size: attr.size || 255,
      required,
      xdefault,
      array: Boolean(attr.array),
    });
  } else if (attr.type === "integer") {
    await tablesDB.createIntegerColumn({
      databaseId,
      tableId,
      key: attr.key,
      required,
      min: attr.min,
      max: Number.isSafeInteger(attr.max) ? attr.max : undefined,
      xdefault,
      array: Boolean(attr.array),
    });
  } else if (attr.type === "double" || attr.type === "float") {
    await tablesDB.createFloatColumn({
      databaseId,
      tableId,
      key: attr.key,
      required,
      min: attr.min,
      max: attr.max,
      xdefault,
      array: Boolean(attr.array),
    });
  } else if (attr.type === "boolean") {
    await tablesDB.createBooleanColumn({
      databaseId,
      tableId,
      key: attr.key,
      required,
      xdefault,
      array: Boolean(attr.array),
    });
  }
  console.log(`  + column ${tableId}.${attr.key}`);
}

async function waitForColumns(databaseId, tableId, keys) {
  const deadline = Date.now() + 60_000;
  while (Date.now() < deadline) {
    const response = await tablesDB.listColumns({
      databaseId,
      tableId,
      queries: [Query.limit(100)],
    });
    const byKey = new Map(response.columns.map((item) => [item.key, item.status]));
    const pending = keys.filter((key) => byKey.get(key) !== "available");
    if (!pending.length) return;
    await new Promise((resolve) => setTimeout(resolve, 1000));
  }
  throw new Error(`Timed out waiting for columns on table "${tableId}".`);
}

async function ensureIndex(databaseId, tableId, index) {
  try {
    await tablesDB.getIndex({ databaseId, tableId, key: index.key });
    return;
  } catch (error) {
    if (error?.code !== 404) throw error;
  }

  const type = index.type === "unique"
    ? TablesDBIndexType.Unique
    : index.type === "fulltext"
      ? TablesDBIndexType.Fulltext
      : TablesDBIndexType.Key;
  await tablesDB.createIndex({
    databaseId,
    tableId,
    key: index.key,
    type,
    columns: index.attributes,
    orders: index.orders,
  });
  console.log(`  + index ${tableId}.${index.key}`);
}

async function main() {
  for (const db of config.databases || []) {
    await ensureDatabase(db);
  }
  for (const table of config.collections || []) {
    const permissions = parsePermissions(table.$permissions);
    try {
      await tablesDB.getTable({
        databaseId: table.databaseId,
        tableId: table.$id,
      });
      await tablesDB.updateTable({
        databaseId: table.databaseId,
        tableId: table.$id,
        name: table.name,
        permissions,
        rowSecurity: Boolean(table.documentSecurity),
        enabled: table.enabled !== false,
      });
      console.log(`Updated table "${table.$id}".`);
    } catch (error) {
      if (error?.code !== 404) throw error;
      await tablesDB.createTable({
        databaseId: table.databaseId,
        tableId: table.$id,
        name: table.name,
        permissions,
        rowSecurity: Boolean(table.documentSecurity),
        enabled: table.enabled !== false,
      });
      console.log(`Created table "${table.$id}".`);
    }

    for (const attr of table.attributes || []) {
      await ensureColumn(table.databaseId, table.$id, attr);
    }
    if ((table.attributes || []).length) {
      await waitForColumns(
        table.databaseId,
        table.$id,
        table.attributes.map((attr) => attr.key),
      );
    }
    for (const index of table.indexes || []) {
      await ensureIndex(table.databaseId, table.$id, index);
    }
  }
  console.log("Appwrite database and tables are ready.");
}

main().catch((error) => {
  console.error("Appwrite setup failed:", error?.message || error);
  process.exitCode = 1;
});
