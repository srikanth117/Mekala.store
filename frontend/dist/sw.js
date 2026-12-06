self.addEventListener("push", (event) => {
  if (!event.data) return;
  let payload = {};
  try {
    payload = event.data.json();
  } catch {
    payload = { body: event.data.text() };
  }
  const data = payload.data || payload;
  event.waitUntil(
    self.registration.showNotification(data.title || "Mekala.Store order update", {
      body: data.body || "Your order status has changed.",
      data: { link: data.link || "/my-orders" },
    }),
  );
});

self.addEventListener("notificationclick", (event) => {
  event.notification.close();
  const requestedUrl = new URL(event.notification.data?.link || "/my-orders", self.location.origin);
  const destination = requestedUrl.origin === self.location.origin
    ? requestedUrl.href
    : new URL("/my-orders", self.location.origin).href;

  event.waitUntil(
    self.clients.matchAll({ type: "window", includeUncontrolled: true }).then(async (clients) => {
      const existingClient = clients.find((client) => new URL(client.url).origin === self.location.origin);
      if (existingClient) {
        await existingClient.navigate(destination);
        return existingClient.focus();
      }
      return self.clients.openWindow(destination);
    }),
  );
});
