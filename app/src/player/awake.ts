// Keeps the screen on while the music plays, as the hands are on the piano, and while pages are read, as a dark phone slows that
// down. Both may want it at once: each has a lock of its own.

/** Asks for a lit screen until the returned function is called. `answer` is told each time whether the browser does it. */
export function stayAwake(answer: (on: boolean) => void = () => {}): () => void {
  let ended = false;
  const locks: WakeLockSentinel[] = [];
  const letGo = () => { for (const lock of locks.splice(0)) void lock.release().catch(() => {}); };
  const ask = async () => {
    if (document.visibilityState !== "visible") return;
    try {
      locks.push(await navigator.wakeLock.request("screen"));
      if (ended) letGo();
      else answer(true);
    } catch {
      if (!ended) answer(false);  // not supported, or the battery is low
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
