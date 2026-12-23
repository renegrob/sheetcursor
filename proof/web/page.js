// Page parameters: pages=a.png,b.png scans these images; nosw=1 doesn't start the service worker;
// batch=2 sets the batch size of the segmentation, with or without a GPU; anything but a positive whole number is ignored.
// Only for tests: fakegpu=wrong pretends there is a GPU that gives wrong results; nojspi=1 pretends the browser has no JSPI.
import {stayAwake} from "./awake.js";
import {copyReport, countNotes, element, enable, log, reportText, setText} from "./screen.js";
const VERSION = import.meta.url.split("/").at(-2);  // the folder this file is in
const query = new URLSearchParams(location.search);
const RELOADS = "proof-reloads", SERVICE_WORKER_TIMEOUT = 15_000, ADAPTER_TIMEOUT = 5_000;
const ONE_PAGE = ["faehrmann-scan.png"];
const FOUR_PAGES = [...ONE_PAGE, "mayer-scan.png", "mendelssohn-scan.png", "beyer-scan.png"];
const OWN_PHOTO = "own photo";  // reports get shared, so they never name the file
const GPU_CHECK = "GPU check", MIN_AGREE = 0.995;
const MODEL_COUNT = 6;
const ASKED_BATCH = /^[1-9]\d*$/.test(query.get("batch")) ? Number(query.get("batch")) : null;
const SCAN_BUTTONS = ["scan-1", "scan-4", "scan-camera", "scan-own", "choice"];

const within = (ms, promise) => Promise.race([promise, new Promise((_, fail) => setTimeout(fail, ms, "timeout"))]);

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
  let reloads = 0;
  try {
    // Only a reload can have followed the note. The note can also turn up later: the reload moves the page to another of
    // Chrome's "browsing context groups", and a page here without COOP, as the app is, still gets the storage from before.
    const reloaded = performance.getEntriesByType("navigation")[0].type === "reload";
    reloads = reloaded ? Number(sessionStorage.getItem(RELOADS)) : 0;
    sessionStorage.removeItem(RELOADS);  // the next visit in this tab may reload again
    await within(SERVICE_WORKER_TIMEOUT, startServiceWorker());
    if (!crossOriginIsolated && !reloads) {
      sessionStorage.setItem(RELOADS, 1);
      location.reload();
      await new Promise(() => {});  // the reload ends this page
    }
  } catch (e) { log(`No service worker: ${e}`); }
  return reloads;
}

/** The version of the service worker that answers this page's requests, or null. */
async function serviceWorkerVersion() {
  try { return (await fetch(import.meta.url)).headers.get("X-Service-Worker"); } catch { return null; }
}

/** The names of the caches; none if the browser blocks them or the address isn't secure. */
async function cacheNames() {
  try { return await caches.keys(); } catch { return []; }
}

/** What stays in the browser between visits; it can be blocked. */
const store = {
  get(key) { try { return JSON.parse(localStorage.getItem(key)); } catch { return null; } },
  set(key, value) { try { localStorage.setItem(key, JSON.stringify(value)); return true; } catch { return false; } },
  remove(key) { try { localStorage.removeItem(key); } catch { /* then nothing was stored either */ } },
};

// The note of what is running. If the tab gets killed, the note is still there on the next visit.
const RUNNING = "proof-running";
const note = (page, mode) => store.set(RUNNING, {page, mode, batch: state.batch});
const removeNote = () => store.remove(RUNNING);

const fakeGpu = query.has("fakegpu");
const TRIAL = `proof-gpu-${VERSION}${fakeGpu ? "-fake" : ""}`;

async function hasAdapter() {
  try { return fakeGpu || !!await within(ADAPTER_TIMEOUT, navigator.gpu?.requestAdapter()); } catch { return false; }
}

/** Starts a scan worker. ask() sends it one request and returns its answer, or {error}. */
function startWorker() {
  const worker = new Worker(new URL("worker.js", import.meta.url), {type: "module"});
  const ask = request => new Promise(done => {
    worker.onerror = e => done({error: `Worker: ${e.message || "could not be loaded"}`});
    worker.onmessage = ({data}) => data.done ? done(data.done) : log(data.log);
    worker.postMessage(request);
  });
  return {ask, stop: () => worker.terminate()};
}

/** Compares the GPU with the slower, reliable way on a piece of a page, in a worker of its own so that all its memory is freed. */
async function tryGpu() {
  setText("status", "Checking the GPU… The first time, this includes a large download.");
  const worker = startWorker(), {agree = 0, gpu_error, error} = await worker.ask({kind: "trial", threads, version: VERSION, fake: fakeGpu});
  worker.stop();
  Object.assign(state.gpu, {trial: agree >= MIN_AGREE ? "passed" : "failed", agree, error: gpu_error ?? error ?? null});
  if (!error) store.set(TRIAL, state.gpu);  // after a failed download, the next visit tries again
}

async function chooseMode() {
  const {gpu} = state;
  if (element("choice").value === "wasm" || !gpu.adapter) return "wasm";
  // without a note, a trial that kills the tab would be repeated on every visit
  if (gpu.trial === "none" && note(GPU_CHECK, "gpu")) await tryGpu();
  return gpu.trial === "passed" ? "gpu" : "wasm";
}

/** Scans the jobs, {page, file?}, one after the other. */
async function scanAll(jobs) {
  const {pages, mode} = state;
  let worker, broken = null;
  for (const [i, {page, file}] of jobs.entries()) {
    note(page, mode);
    if (!worker && !broken) {
      setText("status", "Getting ready to scan… The first time, this includes a large download.");
      worker = startWorker();
      const {error = null, ready_ms = null} = await worker.ask({kind: "start", ep: mode === "gpu" ? "webgpu" : "wasm", threads, version: VERSION, batch: state.batch});
      broken = error;
      state.ready_ms ??= ready_ms;
    }
    if (!broken) setText("status", `Scanning ${page} (${i + 1} of ${jobs.length})…`);
    const result = broken ? {error: broken} : await worker.ask({kind: "scan", page, file});
    pages.push({page, xml: null, notes: null, total_ms: null, wasm_mb: null, largest_batch: null, error: null, ...result, ...(result.xml && {notes: countNotes(result.xml)})});
    setText("result", reportText(state));
    if (result.error) { worker?.stop(); worker = null; }  // the next page gets a fresh worker, as this one may be out of memory
  }
  worker?.stop();
}

async function scan(jobs) {
  self.report = null;  // there is none until this scan has ended
  enable([...SCAN_BUTTONS, "copy"], false);
  const chosenBatch = Number(element("choice").value) || null;  // these choices are for the GPU only
  Object.assign(state, {pages: [], ready_ms: null, message: "", batch: chosenBatch ?? ASKED_BATCH});
  setText("message", "");
  let status = "";
  const screen = stayAwake();
  try {
    state.mode = await chooseMode();
    if (chosenBatch && state.mode === "wasm") state.message = "The GPU can't be used here, so this scan runs without the GPU. ";
    setText("message", state.message);
    await scanAll(jobs);
    const failed = state.pages.filter(p => p.error).length;
    if (failed) state.message += `${failed} of ${jobs.length} page${jobs.length === 1 ? "" : "s"} could not be read.` + (state.mode === "gpu" ? " You can try again with “no GPU”." : "");
    else status = "Finished.";
  } catch (e) { state.message = `The scan stopped: ${e}`; }
  removeNote();
  state.screen_on = screen.on();
  screen.release();
  await finish(status);
}

/** Shows the report and lets the person go on. */
async function finish(status) {
  state.caches = await cacheNames();
  setText("status", status);
  setText("message", state.message);
  setText("result", reportText(state));
  element("download").hidden = await isDownloaded();
  enable(["copy"], true);
  enable(SCAN_BUTTONS, state.jspi);
  self.report = state;
}

async function isDownloaded() {
  try {
    const files = await (await caches.open(`scan-test-${VERSION}`)).keys();
    return files.filter(f => f.url.includes("/models/")).length === MODEL_COUNT;
  } catch { return false; }
}

function crashMessage({page, mode}) {
  if (page === GPU_CHECK) return "Last time, this page stopped while it was checking the GPU. It now scans without the GPU.";
  return `Last time, this page stopped while it was working on ${page === OWN_PHOTO ? "your own photo" : page}. Your device may have run out of memory. `
    + `Nothing is running now. You can try again${mode === "gpu" ? ", best with “no GPU”" : ""}.`;
}

const reloads = query.has("nosw") ? 0 : await isolate();
const threads = crossOriginIsolated ? Math.min(4, navigator.hardwareConcurrency) : 1;
log(`Version ${VERSION}, ${threads} thread(s)`);
const service_worker = await serviceWorkerVersion();
const warning = service_worker && service_worker !== VERSION
  ? `This page is version ${VERSION}, but its service worker is version ${service_worker}.` : null;
if (warning) log(warning);

const crash = store.get(RUNNING);
removeNote();
// The person leaves the page; a killed tab doesn't get here. Not earlier, or the reload in isolate() would remove the note of the last visit.
addEventListener("pagehide", removeNote);
if (crash?.page === GPU_CHECK) store.set(TRIAL, {trial: "failed", agree: 0, error: "The check made the page stop"});
const {trial = "none", agree = 0, error = null} = store.get(TRIAL) ?? {};
const jspi = "Suspending" in WebAssembly && !query.has("nojspi");
const state = {
  isolated: crossOriginIsolated, threads, reloads, version: VERSION, service_worker, warning, caches: [],
  browser: navigator.userAgent, jspi, gpu: {adapter: await hasAdapter(), trial, agree, error}, mode: "wasm", batch: ASKED_BATCH, ready_ms: null, crash, screen_on: null, message: "", pages: [],
};
if (state.gpu.adapter && trial === "passed") state.mode = "gpu";
if (!jspi) {
  state.message = "This browser can't scan, because it lacks a feature called JSPI. Please try the newest version of Chrome on a computer or an Android device.";
} else if (crash) state.message = crashMessage(crash);

const samples = names => names.map(page => ({page}));
element("scan-1").onclick = () => scan(samples(ONE_PAGE));
element("scan-4").onclick = () => scan(samples(FOUR_PAGES));
// Phones offer only the gallery for the one and open the camera at once for the other.
for (const [button, field] of [["scan-own", "photo"], ["scan-camera", "camera"]]) {
  element(button).onclick = () => element(field).click();
  element(field).onchange = ({target}) => {
    const [file] = target.files;
    target.value = "";  // otherwise choosing the same photo again gives no event
    if (file) scan([{page: OWN_PHOTO, file}]);
  };
}
element("copy").onclick = copyReport;

const pages = query.get("pages");
if (pages && jspi && !crash) await scan(samples(pages.split(",")));
else await finish("");
