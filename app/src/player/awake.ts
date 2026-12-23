// Keeps the screen on while the music plays: the hands are on the piano, not on the screen.

/** Asks for a lit screen until the returned function is called. A refusal is ignored. */
export function stayAwake(): () => void {
  let ended = false;
  const locks: WakeLockSentinel[] = [];
  const letGo = () => { for (const lock of locks.splice(0)) void lock.release().catch(() => {}); };
  const ask = async () => {
    if (document.visibilityState !== "visible") return;
    try {
      locks.push(await navigator.wakeLock.request("screen"));
      if (ended) letGo();
    } catch {
      // not supported, or the battery is low
    }
  };
  document.addEventListener("visibilitychange", ask);  // the browser lets go whenever the user leaves the page
  void ask();
  return () => {
    ended = true;
    document.removeEventListener("visibilitychange", ask);
    letGo();
  };
}
