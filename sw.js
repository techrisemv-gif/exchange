// Lets phones install the app. It keeps nothing offline: every request goes to the network,
// and the app's own files are always checked with GitHub, so updates show straight away.
self.addEventListener("install", () => self.skipWaiting());
self.addEventListener("activate", e => e.waitUntil(self.clients.claim()));
self.addEventListener("fetch", e => {
  const same = new URL(e.request.url).origin === self.location.origin;
  e.respondWith(same ? fetch(e.request, { cache: "no-cache" }) : fetch(e.request));
});
