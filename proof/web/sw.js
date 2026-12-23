// Adds the headers that threads need, and keeps the site's files for offline use.
importScripts("version.js");
const PREFIX = "scan-test-", CACHE = PREFIX + VERSION;
const START_PAGE = new URL("./", location).href, FILES = `${START_PAGE}${VERSION}/`;
const HEADERS = {"Cross-Origin-Opener-Policy": "same-origin", "Cross-Origin-Embedder-Policy": "require-corp", "Cross-Origin-Resource-Policy": "same-origin",
  "X-Service-Worker": VERSION};

// "no-cache" makes the browser ask whether its own copy is still current. GitHub's servers ignore it and can answer with
// an old file for minutes. So the address of a file names its version, and the pages outside that folder name it inside.
const download = url => fetch(url, {cache: "no-cache"});
const isOwn = async (url, response) => url.startsWith(FILES)
  || /html/.test(response.headers.get("Content-Type")) && (await response.clone().text()).includes(`/${VERSION}/`);

async function save(url, response) {
  // put() stores nothing if the download breaks off or the storage is full; the page can still use the response
  try { await (await caches.open(CACHE)).put(url, response); } catch (e) { console.warn(`Not kept for offline use: ${url}`, e); }
}

// Fails, and with it the installation, while one of the files is still missing or old; the next visit tries again
async function start(url) {
  const response = await download(url);
  if (response.status !== 200 || !await isOwn(url, response)) throw new Error(`Not version ${VERSION}: ${url}`);
  await save(url, response);
}

async function answer(event) {
  const {url, mode} = event.request, isPage = mode === "navigate";
  const key = isPage ? url.split(/[?#]/)[0] : url;  // one copy of a page, whatever its parameters
  const find = async () => (await caches.open(CACHE)).match(key);
  let response = isPage ? null : await find();
  if (!response) {
    try {
      response = await download(url);
      const copy = response.clone();
      if (response.status === 200) event.waitUntil(isOwn(key, copy).then(own => own && save(key, copy), () => {}));
    } catch (e) {
      response = isPage && await find();
      if (!response) throw e;
    }
  }
  const headers = new Headers(response.headers);
  for (const [name, value] of Object.entries(HEADERS)) headers.set(name, value);
  return new Response(response.body, {status: response.status, statusText: response.statusText, headers});
}

self.addEventListener("install", event => { self.skipWaiting(); event.waitUntil(Promise.all([START_PAGE, FILES + "page.js", FILES + "screen.js", FILES + "awake.js"].map(start))); });
// other projects on the same github.io address have caches too, so delete only our own
self.addEventListener("activate", event => event.waitUntil(caches.keys().then(names =>
  Promise.all(names.filter(n => n.startsWith(PREFIX) && n !== CACHE).map(n => caches.delete(n))))));
self.addEventListener("fetch", event => {
  if (event.request.headers.has("X-Direct")) return;  // the scan worker downloads and stores large files itself
  if (event.request.method === "GET" && new URL(event.request.url).origin === location.origin) event.respondWith(answer(event));
});
