// Starts the app in its newest version. The browser itself lets a new one, which is complete by then, start only once no tab
// is open. So a page that starts asks it to take over, and is loaded again, before anything is shown or done.
import {ask} from "./page.ts";

const RELOADED = "sheetcursor-renewed";  // in this tab: when this reloaded the page, until that has started
const FRESH = 60_000;  // ms
const PATIENCE = 2000;  // ms
const AGAIN = 250;  // ms

/** Whether a waiting version has taken over. It refuses while another tab has the app open. */
async function takeOver(until: number) {
  const {serviceWorker} = navigator, waiting = (await serviceWorker?.getRegistration())?.waiting;
  if (!waiting) return false;
  const changed = new Promise<boolean>(done => serviceWorker.addEventListener("controllerchange", () => done(true), {once: true}));
  if (!await ask(waiting, {kind: "take over", until})) return false;
  // Chrome waits until the old worker has had nothing to do for a while, unless it is asked again when that is so
  const timer = setInterval(() => { if (Date.now() < until) void ask(waiting, {kind: "take over", until}); else clearInterval(timer); }, AGAIN);
  return changed;
}

/** Whether a new version has started since this page was requested. The page would be of one version and its service worker of another. */
async function isReplaced() {
  const worker = navigator.serviceWorker?.controller;
  // The old scan test page's worker would not answer, and a question keeps it from making room for the app's. That one can
  // be in charge only once it has all files, and then it has noted this address (COMPLETE in sw.ts).
  if (!worker || !await caches.match("complete")) return false;
  return !await ask(worker, {kind: "yours?"});
}

/** Whether this start is already the second one, after the reload below. */
function isAgain() {
  const at = Number(sessionStorage.getItem(RELOADED));
  sessionStorage.removeItem(RELOADED);
  return Date.now() - at < FRESH;
}

/** Resolves if the page can go on as it is. Otherwise it is loaded again in the newest version, once: whatever comes then, it goes on. */
export async function startNewest() {
  try {
    if (isAgain()) return;
    const late = new Promise<boolean>(done => setTimeout(done, PATIENCE, false));
    const renew = (async () => await takeOver(Date.now() + PATIENCE) || await isReplaced())();
    if (!await Promise.race([renew, late])) return;
    sessionStorage.setItem(RELOADED, String(Date.now()));
  } catch {
    return;  // blocked
  }
  location.reload();
  await new Promise(() => {});  // the reload ends this page
}
