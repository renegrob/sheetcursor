// Adds the headers that threads need, and keeps the site's files for offline use.
importScripts("version.js");
const PREFIX = "proof-", CACHE = PREFIX + VERSION;
const START = ["./", "version.js", `page.js?v=${VERSION}`];
const HEADERS = {"Cross-Origin-Opener-Policy": "same-origin", "Cross-Origin-Embedder-Policy": "require-corp", "Cross-Origin-Resource-Policy": "same-origin"};

// "no-cache" asks the server whether the browser's own copy is still current, so no old file gets into a new cache
const download = url => fetch(url, {cache: "no-cache"});

async function save(url, response) {
  // put() stores nothing if the download breaks off or the storage is full; the page can still use the response
  try { await (await caches.open(CACHE)).put(url, response); } catch (e) { console.warn(`Not kept for offline use: ${url}`, e); }
}

async function start(url) {
  const response = await download(url);
  if (response.status !== 200) throw new Error(`${response.status} ${url}`);
  await save(url, response);
}

async function answer(event) {
  const {url, mode} = event.request;
  const key = mode === "navigate" ? url.split(/[?#]/)[0] : url;  // one copy of a page, whatever its parameters
  const find = async () => (await caches.open(CACHE)).match(key);
  const newest = mode === "navigate" || /\/(version|sw)\.js$/.test(key);
  let response = newest ? null : await find();
  if (!response) {
    try {
      response = await download(url);
      if (response.status === 200) event.waitUntil(save(key, response.clone()));
    } catch (e) {
      response = newest && await find();
      if (!response) throw e;
    }
  }
  const headers = new Headers(response.headers);
  for (const [name, value] of Object.entries(HEADERS)) headers.set(name, value);
  return new Response(response.body, {status: response.status, statusText: response.statusText, headers});
}

self.addEventListener("install", event => { self.skipWaiting(); event.waitUntil(Promise.all(START.map(start))); });
// other projects on the same github.io address have caches too, so delete only our own
self.addEventListener("activate", event => event.waitUntil(caches.keys().then(names =>
  Promise.all(names.filter(n => n.startsWith(PREFIX) && n !== CACHE).map(n => caches.delete(n))))));
self.addEventListener("fetch", event => {
  if (event.request.headers.has("X-Direct")) return;  // the scan worker downloads and stores large files itself
  if (event.request.method === "GET" && new URL(event.request.url).origin === location.origin) event.respondWith(answer(event));
});
