// What the tabs of the app use between them. A browser can forbid both together with the storage. Then the tabs share nothing,
// and each does without.

export function channel(name: string): BroadcastChannel | undefined {
  try { return new BroadcastChannel(name); } catch { return undefined; }
}

/** Does the work while this tab has the lock, or where locks are forbidden, without one. `mine` is false if `ifAvailable` is asked for and another tab has it. */
export async function withLock(name: string, options: LockOptions, work: (mine: boolean) => Promise<void>): Promise<void> {
  let answered = false;
  try {
    return await navigator.locks.request(name, options, lock => {
      answered = true;
      return work(lock !== null);
    });
  } catch (error) {
    if (answered) throw error;  // of the work itself
  }
  await work(true);
}
