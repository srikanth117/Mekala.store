import {
  COLLECTIONS,
  ID,
  Permission,
  Role,
  appwriteConfig,
  getAppwriteAccount,
  getAppwriteTablesDB,
  subscribeChannels,
  tableRowsChannel,
} from "./appwrite.js";
import { getCurrentUser } from "./authService.js";

const statusLabels = {
  pending_confirmation: "received and awaiting confirmation",
  pending: "waiting for confirmation",
  confirmed: "confirmed",
  preparing: "being prepared",
  ready: "ready",
  out_for_delivery: "out for delivery",
  delivered: "delivered",
  completed: "complete",
  cancelled: "cancelled",
};

function assertNotificationSetup() {
  if (typeof window === "undefined" || !("Notification" in window)) {
    throw new Error("This browser does not support notifications.");
  }
  if (!window.isSecureContext) {
    throw new Error("Browser notifications require a secure (HTTPS or localhost) website.");
  }
}

async function getTokenDocumentId(token) {
  const digest = await window.crypto.subtle.digest("SHA-256", new TextEncoder().encode(token));
  return Array.from(new Uint8Array(digest), (byte) => byte.toString(16).padStart(2, "0")).slice(0, 18).join("");
}

export async function enableOrderNotifications(user) {
  if (!user?.uid) throw new Error("Sign in to enable order notifications.");
  assertNotificationSetup();

  const permission = await Notification.requestPermission();
  if (permission !== "granted") {
    throw new Error(permission === "denied"
      ? "Notifications are blocked in your browser settings."
      : "Allow notifications in your browser to receive order updates.");
  }

  if ("serviceWorker" in navigator) {
    await navigator.serviceWorker.register("/sw.js", { scope: "/" });

    if (appwriteConfig.vapidKey && "PushManager" in window) {
      const registration = await navigator.serviceWorker.ready;
      const subscription = await registration.pushManager.subscribe({
        userVisibleOnly: true,
        applicationServerKey: appwriteConfig.vapidKey,
      });
      const serialized = JSON.stringify(subscription);
      const target = await getAppwriteAccount().createPushTarget({
        targetId: ID.unique(),
        identifier: serialized,
        ...(appwriteConfig.pushProviderId ? { providerId: appwriteConfig.pushProviderId } : {}),
      });
      const tokenId = await getTokenDocumentId(serialized);
      await getAppwriteTablesDB().createRow({
        databaseId: appwriteConfig.databaseId,
        tableId: COLLECTIONS.notificationTargets,
        rowId: tokenId,
        data: {
          uid: user.uid,
          targetId: target.$id,
          token: serialized,
          updatedAt: new Date().toISOString(),
        },
        permissions: [
          Permission.read(Role.user(user.uid)),
          Permission.update(Role.user(user.uid)),
          Permission.delete(Role.user(user.uid)),
        ],
      }).catch(() => {});
    }
  }

  window.dispatchEvent(new Event("mekala-order-notifications-enabled"));
}

export async function listenForOrderNotifications() {
  if (typeof window === "undefined" || !("Notification" in window) || Notification.permission !== "granted") {
    return () => {};
  }

  const currentUser = await getCurrentUser();
  if (!currentUser?.uid) return () => {};

  const lastStatuses = new Map();

  return subscribeChannels(tableRowsChannel(COLLECTIONS.orders), (event) => {
    const order = event?.payload;
    if (!order || order.uid !== currentUser.uid) return;
    const orderId = order.orderId || order.$id;
    const previous = lastStatuses.get(orderId);
    if (previous === order.status) return;
    lastStatuses.set(orderId, order.status);

    const statusCopy = statusLabels[order.status] || "updated";
    const notification = new Notification("Mekala.Store order update", {
      body: `Order #${String(orderId).slice(-8)} is now ${statusCopy}. Tap to track your order.`,
      data: { link: `/order-tracking?id=${encodeURIComponent(orderId)}` },
    });
    notification.onclick = () => {
      window.focus();
      window.location.assign(`/order-tracking?id=${encodeURIComponent(orderId)}`);
    };
  });
}
