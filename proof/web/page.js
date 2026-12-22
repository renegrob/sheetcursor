// Page parameters: pages=a.png,b.png scans these images; nosw=1 does without the service worker.
const query = new URLSearchParams(location.search);
const show = (id, text) => { document.getElementById(id).textContent += text + "\n"; };
const RELOADS = "proof-reloads", SERVICE_WORKER_TIMEOUT = 15_000;

/** Waits until the newest service worker has taken over, which also deletes the files of older versions. */
async function startServiceWorker() {
  const registration = await navigator.serviceWorker.register("sw.js", {updateViaCache: "none"});
  await registration.update().catch(() => {});  // fails when offline
  const worker = registration.installing || registration.waiting || registration.active;
  const settled = () => ["activated", "redundant"].includes(worker.state);
  if (!settled()) await new Promise(done => worker.addEventListener("statechange", () => settled() && done()));
}

/** Gets the page isolated, which threads need, by at most one reload. Returns the number of reloads. */
async function isolate() {
  try {
    await Promise.race([startServiceWorker(), new Promise((_, fail) => setTimeout(fail, SERVICE_WORKER_TIMEOUT, "timeout"))]);
    if (!crossOriginIsolated && !sessionStorage.getItem(RELOADS)) {
      sessionStorage.setItem(RELOADS, 1);
      location.reload();
      await new Promise(() => {});  // the reload ends this page
    }
  } catch (e) { show("log", `No service worker: ${e}`); }
  const reloads = Number(sessionStorage.getItem(RELOADS));
  sessionStorage.removeItem(RELOADS);  // the next visit in this tab may reload again
  return reloads;
}

/** Runs the worker and returns its result, or {error}. */
function scan(pages, threads) {
  return new Promise(done => {
    const worker = new Worker("worker.js", {type: "module"});
    worker.onerror = e => done({error: `Worker: ${e.message || "could not be loaded"}`});
    worker.onmessage = ({data}) => data.done ? done(data.done) : show("log", data.log);
    worker.postMessage({ep: "wasm", threads, pages, version: VERSION});
  });
}

const reloads = query.has("nosw") ? 0 : await isolate();
const threads = crossOriginIsolated ? Math.min(4, navigator.hardwareConcurrency) : 1;
show("log", `Version ${VERSION}, ${threads} thread(s)`);
const pages = query.get("pages");
const result = pages ? await scan(pages, threads) : {pages: []};
self.report = {
  isolated: crossOriginIsolated, threads, reloads, version: VERSION, caches: await caches.keys(),
  pages: result.pages ?? pages.split(",").map(page => ({page, xml: null, total_ms: null, error: result.error})),
};
show("result", JSON.stringify(report, null, 2));
