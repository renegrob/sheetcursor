// Takes the place of the scan test page's service worker, clears that page's files away and goes too. The app has its own
// worker, one folder up.
self.addEventListener("install", () => self.skipWaiting());
self.addEventListener("activate", event => event.waitUntil((async () => {
  await deleteCaches();
  await self.clients.claim();
  await self.registration.unregister();
  // Tabs that still show the old page. Not to index.html: servers can answer with the old one for minutes.
  const tabs = await self.clients.matchAll({type: "window"});
  await Promise.all(tabs.map(tab => tab.navigate("leave.html").catch(() => {})));
  await deleteCaches();  // until it was gone, the old page could make its cache anew
})()));

/** The app and other projects at the same github.io address have caches too, so this deletes only the old page's. */
async function deleteCaches() {
  const names = await caches.keys();
  await Promise.all(names.filter(name => name.startsWith("scan-test-")).map(name => caches.delete(name)));
}
