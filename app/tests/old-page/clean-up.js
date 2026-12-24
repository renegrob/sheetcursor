// The scan test page lived at this address, and browsers that visited it still run its service worker. The browser
// looks for a new one at each visit, finds this one, and this one clears the old page's files away and goes too.
// The app registers no service worker.
self.addEventListener("install", () => self.skipWaiting());
self.addEventListener("activate", event => event.waitUntil((async () => {
  // other sites on the same github.io address have caches too, so delete only the old page's
  const names = await caches.keys();
  await Promise.all(names.filter(name => name.startsWith("proof-")).map(name => caches.delete(name)));
  await self.registration.unregister();
})()));
