// Lets phones install the app. It keeps nothing offline: every request goes to the network,
// so updates on GitHub show straight away.
self.addEventListener("install", () => self.skipWaiting());
self.addEventListener("activate", e => e.waitUntil(self.clients.claim()));
self.addEventListener("fetch", e => e.respondWith(fetch(e.request)));
