// Gawi service worker: shows reminders sent by web push and opens the right page on click.
// No fetch handler and no caching: the app always loads fresh from the network.
self.addEventListener("install", () => self.skipWaiting());
self.addEventListener("activate", (event) => event.waitUntil(self.clients.claim()));

const safePath = (url) => (typeof url === "string" && url.startsWith("/") && !url.startsWith("//") ? url : "/today");

self.addEventListener("push", (event) => {
  let data = {};
  try {
    data = event.data ? event.data.json() : {};
  } catch {
    data = {};
  }
  const title = typeof data.title === "string" && data.title ? data.title.slice(0, 120) : "Gawi";
  const body = typeof data.body === "string" ? data.body.slice(0, 240) : "";
  event.waitUntil(
    self.registration.showNotification(title, {
      body,
      tag: typeof data.tag === "string" ? data.tag : undefined,
      icon: "/icon.svg",
      badge: "/icon.svg",
      data: { url: safePath(data.url) },
    }),
  );
});

self.addEventListener("notificationclick", (event) => {
  event.notification.close();
  const url = new URL(safePath(event.notification.data?.url), self.location.origin);
  event.waitUntil(
    (async () => {
      const windows = await self.clients.matchAll({ type: "window", includeUncontrolled: true });
      for (const client of windows) {
        if (new URL(client.url).origin !== url.origin) continue;
        try {
          await client.focus();
          await client.navigate(url.href);
          return;
        } catch {
          // An uncontrolled tab can't be navigated from here; open a fresh one instead.
        }
      }
      await self.clients.openWindow(url.href);
    })(),
  );
});
