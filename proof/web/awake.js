// Keeps the screen on, because a phone that locks its screen slows a scan down or ends it.

/** Asks for a lit screen until release() is called. on() tells whether the browser agreed. */
export function stayAwake() {
  let lock = null, ended = false;
  const ask = async () => {
    if (ended || document.visibilityState !== "visible") return;
    try { lock = await navigator.wakeLock.request("screen"); } catch { lock = null; }  // not supported, or the battery is low
    if (ended) lock?.release();
  };
  document.addEventListener("visibilitychange", ask);  // the browser lets go whenever the person leaves the page
  ask();
  return {
    on: () => !!lock && !lock.released,  // the browser can let go by itself
    release() {
      ended = true;
      document.removeEventListener("visibilitychange", ask);
      lock?.release();
    },
  };
}
