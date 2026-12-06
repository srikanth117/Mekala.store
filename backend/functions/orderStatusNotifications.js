const { ID } = require("node-appwrite");

const statusMessages = {
  pending_confirmation: "We've received your order and will confirm it shortly.",
  pending: "Your order is waiting for confirmation.",
  confirmed: "Your order has been confirmed.",
  preparing: "Your order is being prepared.",
  ready: "Your order is ready.",
  out_for_delivery: "Your order is out for delivery.",
  delivered: "Your order has been delivered.",
  completed: "Your order is complete.",
  cancelled: "Your order has been cancelled.",
};

async function notifyCustomersOnOrderStatusChange(context) {
  const { order, messaging, log, error: logError } = context;
  if (!order || typeof order.uid !== "string" || !order.uid || typeof order.status !== "string") {
    log?.("Skipping order notification because the order has no customer UID or status.");
    return { sent: false };
  }

  const body = statusMessages[order.status];
  if (!body) {
    log?.(`Skipping order notification for unsupported status: ${order.status}`);
    return { sent: false };
  }

  const orderId = order.orderId || order.$id || "";
  try {
    const message = await messaging.createPush({
      messageId: ID.unique(),
      title: "Mekala.Store order update",
      body: `Order #${orderId.slice(-8)}: ${body} Tap to track your order.`,
      users: [order.uid],
      data: {
        link: `/order-tracking?id=${encodeURIComponent(orderId)}`,
        orderId,
        status: order.status,
      },
    });
    log?.(`Order status push queued for order ${orderId} (${message.$id}).`);
    return { sent: true, messageId: message.$id };
  } catch (err) {
    // Do not fail the function if push targets or push provider are not yet configured for this user.
    logError?.(`Order status push skipped/failed for order ${orderId}: ${err?.message || err}`);
    return { sent: false, reason: err?.message || "Push provider or target unavailable." };
  }
}

module.exports = {
  notifyCustomersOnOrderStatusChange,
};
