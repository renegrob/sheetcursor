// Starts the service worker, which keeps the app for offline use and adds the headers for threads. A page has threads only if
// it was loaded through that worker, so the first visit needs one reload, just before the first sheet music is added.
import {isBusy} from "../busy.ts";
import {ask} from "./page.ts";

const RELOADED = "sheetcursor-reloaded";  // in this tab: when the reload was, or 0 once the window is open again
const FRESH = 60_000;  // ms
const AT_ONCE = 32;  // downloads

let patience = 5000;  // ms
let registering: Promise<ServiceWorkerRegistration | undefined> | undefined;

/** Into the browser's own cache, where the worker finds them while it is installed. What fails here it downloads itself. */
async function fetchAhead(paths: string[]) {
  const left = paths.values();
  await Promise.all(Array.from({length: AT_ONCE}, async () => {
    for (const path of left) await fetch(path).then(response => response.blob()).catch(() => {});
  }));
}

/** Undefined if the browser blocks it or it can't be downloaded. The development server has none. */
function register() {
  if (!import.meta.env.PROD || !navigator.serviceWorker) return Promise.resolve(undefined);
  if (registering) return registering;
  navigator.serviceWorker.addEventListener("message", ({data}) => { if (data.kind === "fetch ahead") void fetchAhead(data.paths); });
  return registering = navigator.serviceWorker.register("sw.js").catch(error => {
    console.warn("Not kept for offline use:", error);
    return undefined;
  });
}

/**
 * Downloads the app for offline use once the page has nothing else to do. Who saves data gets it only with the first sheet
 * music, see isolate(). A worker that is there already may have something to tidy up.
 */
export function keepOffline() {
  (window.requestIdleCallback ?? setTimeout)(async () => {  // Safari has no requestIdleCallback
    if (!(navigator as {connection?: {saveData?: boolean}}).connection?.saveData) await register();
    const worker = navigator.serviceWorker?.controller;
    if (worker) void ask(worker, {kind: "started"});
  });
}

/** Whether all of the app is kept for offline use. Resolves once a worker is there, and maybe never. */
export async function kept(): Promise<boolean> {
  if (!navigator.serviceWorker) return false;
  return ask((await navigator.serviceWorker.ready).active!, {kind: "kept?"});
}

const ready = async () => !!await register() && !!await navigator.serviceWorker.ready;

/**
 * Reloads the page if that brings threads, at most once in a tab. Resolves if there is no reload. A worker that is still
 * downloading gets a few seconds, once. `wanted` tells whether the user is still waiting. While something runs that a reload
 * would cut off there is none; the next time there can be.
 */
export async function isolate(wanted: () => boolean) {
  if (crossOriginIsolated || isBusy()) return;
  try {
    if (sessionStorage.getItem(RELOADED)) return;
    const wait = patience, late = new Promise<boolean>(done => setTimeout(done, wait, false));
    const there = await Promise.race([ready(), late]);
    if (!there) patience = 0;
    if (!there || !wanted() || isBusy()) return;
    sessionStorage.setItem(RELOADED, String(Date.now()));  // if this is blocked there is no reload, as it might not stay the only one
  } catch {
    return;
  }
  location.reload();
  await new Promise(() => {});  // the reload ends this page
}

/**
 * Whether the page was just reloaded for the window for adding sheet music. True only once. A page with the headers and one
 * without don't share what they write from then on, so an old note can turn up again; its time tells.
 */
export function comesBack(): boolean {
  try {
    const at = Number(sessionStorage.getItem(RELOADED));
    if (at) sessionStorage.setItem(RELOADED, "0");
    return Date.now() - at < FRESH;
  } catch {
    return false;
  }
}
