// The service worker. It keeps the app's files for offline use, each version apart, and adds the headers that threads need,
// which GitHub Pages can't send. The scanner keeps its own files (src/scanner/files.ts).
import app from "virtual:app-files";

const worker = globalThis as unknown as ServiceWorkerGlobalScope;

const OURS = "sheetcursor-app-", CACHE = OURS + app.version;
const SOUNDS = "sheetcursor-sounds";  // of all versions: the sounds that someone here has chosen
const OLD_TEST_PAGE = /^(proof|scan-test)-/;  // it was at this address before the app, and then in scan-test/
const ROOT = new URL("./", location.href).href;
const OLDER = `${ROOT}older-versions`;  // no file of the site: the names of the caches that this version has replaced
const COMPLETE = `${ROOT}complete`;  // no file either: this version has all of its files, for src/offline/newest.ts
const AT_ONCE = 6;  // downloads
const HEADERS = {"Cross-Origin-Opener-Policy": "same-origin", "Cross-Origin-Embedder-Policy": "require-corp", "Cross-Origin-Resource-Policy": "same-origin"};

async function isRight(response: Response, sha256: string) {
  const digest = new Uint8Array(await crypto.subtle.digest("SHA-256", await response.clone().arrayBuffer()));
  return Array.from(digest, byte => byte.toString(16).padStart(2, "0")).join("") === sha256;  // toHex() needs Chrome 140
}

const cachesOfOthers = async () => (await caches.keys()).filter(name => name.startsWith(OURS) && name !== CACHE);

/** Whether at most one tab has the app open, also counting those that this worker doesn't control. */
async function isOnlyTab() {
  const windows = await worker.clients.matchAll({type: "window", includeUncontrolled: true});
  return windows.filter(({url}) => url.startsWith(ROOT) && !url.startsWith(`${ROOT}scan-test/`)).length <= 1;
}

/** Whether a page is of this version, told by the address of its code. */
const isOwn = (page: string) => page.startsWith(ROOT) && Object.hasOwn(app.files, page.slice(ROOT.length));

/** Keeps one file: the copy that is there already, also from another version, or else a download. `ahead`: a page may just have fetched it. */
async function keep(path: string, sha256: string, cache: Cache, others: Cache[], ahead = false) {
  const address = ROOT + path;
  for (const from of [cache, ...others]) {
    const kept = await from.match(address);
    if (kept && await isRight(kept, sha256)) return from === cache ? undefined : cache.put(address, kept);
  }
  // GitHub's servers can answer with an old file for minutes after an update
  for (const mode of ahead ? ["default", "no-cache"] as const : ["no-cache"] as const) {
    const response = await fetch(address, {cache: mode});
    if (response.ok && await isRight(response, sha256)) return cache.put(address, response);
  }
  throw new Error(`Not of version ${app.version}: ${path}`);
}

/**
 * On the first visit the page fetches the files ahead, into the browser's own cache (src/offline/isolate.ts). Chrome gives a
 * worker only 3 downloads at once while it is installed, and GitHub can take half a second for each of the many small files.
 */
async function askForHelp() {
  const paths = await missing();
  for (const page of await worker.clients.matchAll({type: "window", includeUncontrolled: true})) {
    if (page.url.startsWith(ROOT)) return page.postMessage({kind: "fetch ahead", paths});
  }
}

/** Fails while a file is missing, old or cut off. The version before then stays, and the next visit goes on with the rest. */
async function install() {
  const cache = await caches.open(CACHE), names = await cachesOfOthers();
  const others = await Promise.all(names.map(name => caches.open(name))), left = Object.entries(app.files).values();
  const first = !names.length;
  if (first) await askForHelp();
  await Promise.all(Array.from({length: AT_ONCE}, async () => {
    for (const [path, sha256] of left) await keep(path, sha256, cache, others, first);
  }));
  await cache.put(COMPLETE, new Response());
  // Another version of the app may be open, so this one waits until that is closed, or a page asks it to take over. The old
  // test page's worker needs no such care.
  if (first) await worker.skipWaiting();
}

/** Other projects at the same github.io address have caches too, so this deletes only the app's own. */
async function activate() {
  const older = await cachesOfOthers();
  // A page of an older version may still be open. Its files go once a page of this version has started.
  if (older.length) await (await caches.open(CACHE)).put(OLDER, Response.json(older));
  await Promise.all((await caches.keys()).filter(name => OLD_TEST_PAGE.test(name)).map(name => caches.delete(name)));
  await worker.clients.claim();
}

/** A page of this version has started: deletes what older ones have left behind, and stores again what the browser has lost. */
async function tidy() {
  const cache = await caches.open(CACHE), older = await cache.match(OLDER), {installing, waiting} = worker.registration;
  if (older && !installing && !waiting && await isOnlyTab()) {
    await Promise.all((await older.json() as string[]).map(name => caches.delete(name)));
    await cache.delete(OLDER);
  }
  await tidySounds();
  if ((navigator as {connection?: {saveData?: boolean}}).connection?.saveData) return;
  for (const path of await missing()) await keep(path, app.files[path], cache, []);
  await cache.put(COMPLETE, new Response());
}

/** Deletes the sounds that this version doesn't have any more, or has otherwise. */
async function tidySounds() {
  if (!await caches.has(SOUNDS)) return;
  const cache = await caches.open(SOUNDS);
  for (const request of await cache.keys()) {
    const sha256 = app.sounds[request.url.slice(ROOT.length)], kept = await cache.match(request);
    if (!sha256 || !kept || !await isRight(kept, sha256)) await cache.delete(request);
  }
}

async function missing(): Promise<string[]> {
  const there = new Set((await (await caches.open(CACHE)).keys()).map(({url}) => url));
  return Object.keys(app.files).filter(path => !there.has(ROOT + path));
}

/** The browser can lose the copy. Then the site has the file, or that of a newer version, which is not kept. */
async function download(request: Request, path: string, event: FetchEvent): Promise<Response> {
  const response = await fetch(request), copy = response.clone(), sha256 = app.files[path];
  if (response.ok && sha256) {
    event.waitUntil((async () => { if (await isRight(copy, sha256)) await (await caches.open(CACHE)).put(ROOT + path, copy); })().catch(() => {}));
  }
  return response;
}

/** The copy of a file. A page of an older version gets its own: by the file's address if that has a version, or because it says who it is. */
async function copyOf(path: string, page: string | null): Promise<Response | undefined> {
  if (!Object.hasOwn(app.files, path)) return caches.match(ROOT + path);
  if (page && !isOwn(page)) {
    for (const name of await cachesOfOthers()) {
      const cache = await caches.open(name), kept = await cache.match(page) && await cache.match(ROOT + path);
      if (kept) return kept;
    }
  }
  return caches.match(ROOT + path, {cacheName: CACHE});
}

async function answer(event: FetchEvent, path: string): Promise<Response> {
  const kept = await copyOf(path, event.request.headers.get("X-Page")).catch(() => undefined);
  const {body, status, statusText, headers} = kept ?? await download(event.request, path, event);
  const all = new Headers(headers);
  for (const [name, value] of Object.entries(HEADERS)) all.set(name, value);
  return new Response(body, {status, statusText, headers: all});
}

/** A sound that someone has chosen: from then on it is kept. */
async function answerSound({request}: FetchEvent, path: string): Promise<Response> {
  const kept = await caches.match(ROOT + path, {cacheName: SOUNDS}).catch(() => undefined);
  if (kept && await isRight(kept, app.sounds[path])) return kept;
  const response = await fetch(request, {cache: "no-cache"}), copy = response.clone();
  // before it is answered, so that the page finds everything kept once it has it all
  if (response.ok && await isRight(copy, app.sounds[path])) await caches.open(SOUNDS).then(cache => cache.put(ROOT + path, copy)).catch(() => {});
  return response;
}

/** Takes over from the version before, if the page that asks is the only one and still waits. */
async function takeOver(until: number, answer: MessagePort) {
  const may = await isOnlyTab() && Date.now() < until;
  answer.postMessage(may);
  if (may) await worker.skipWaiting();
}

worker.addEventListener("install", event => event.waitUntil(install()));
worker.addEventListener("activate", event => event.waitUntil(activate()));
worker.addEventListener("message", event => {  // from src/offline
  const {kind, page, until} = event.data, [port] = event.ports;
  if (kind === "take over") event.waitUntil(takeOver(until, port));
  if (kind === "yours?") port.postMessage(isOwn(page));
  if (kind === "started" && isOwn(page)) event.waitUntil(tidy());
  if (kind === "kept?") event.waitUntil(missing().then(paths => port.postMessage(!paths.length)));
});
worker.addEventListener("fetch", event => {
  const {request} = event;
  if (request.method !== "GET" || !request.url.startsWith(ROOT) || request.headers.has("X-Direct")) return;
  const path = request.url.slice(ROOT.length).replace(/[?#].*/, "") || "index.html";
  if (Object.hasOwn(app.sounds, path)) event.respondWith(answerSound(event, path));
  else if (Object.hasOwn(app.files, path) || /^(assets|pdfjs)\//.test(path)) event.respondWith(answer(event, path));
});
