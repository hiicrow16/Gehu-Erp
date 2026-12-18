/* EMS Command service worker (scope /ems/): makes EMS Command installable and shows push notifications.
   It keeps no EMS data on the device: pages and the API always come from the network. */
self.addEventListener("install", () => self.skipWaiting());
self.addEventListener("activate", (e) => e.waitUntil(self.clients.claim()));
self.addEventListener("fetch", (e) => {
  const r = e.request;
  if (r.method !== "GET" || r.mode !== "navigate") return; // only page loads: offline gets a short message
  e.respondWith(fetch(r).catch(() => new Response('<!DOCTYPE html><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>EMS Command</title><body style="font-family:system-ui;background:#0b1220;color:#e5e7eb;display:grid;place-items:center;min-height:100vh;margin:0"><div style="text-align:center;padding:24px"><h1 style="font-size:20px">You\'re offline</h1><p>EMS Command needs a connection. It will load again when you are back online.</p><button onclick="location.reload()" style="padding:10px 16px;border-radius:8px;border:0;background:#dc2626;color:#fff">Try again</button></div>', { headers: { "Content-Type": "text/html; charset=utf-8" } })));
});
self.addEventListener("push", (e) => {
  let d = {}; try { d = e.data ? e.data.json() : {}; } catch (x) { d = { title: "EMS Command", body: e.data ? e.data.text() : "" }; }
  e.waitUntil(self.registration.showNotification(d.title || "EMS Command", { body: d.body || "", icon: "/ems/img/icon-192.png", badge: "/ems/img/badge-96.png", tag: d.tag || "ems", renotify: !!d.urgent, requireInteraction: !!d.urgent, data: { link: d.link || "/ems/dashboard" } }));
});
self.addEventListener("notificationclick", (e) => {
  e.notification.close();
  const url = new URL((e.notification.data && e.notification.data.link) || "/ems/dashboard", self.location.origin).href;
  e.waitUntil(self.clients.matchAll({ type: "window", includeUncontrolled: true }).then((list) => {
    for (const c of list) if (c.url.startsWith(self.location.origin + "/ems")) { c.focus(); return c.navigate ? c.navigate(url) : null; }
    return self.clients.openWindow(url);
  }));
});
