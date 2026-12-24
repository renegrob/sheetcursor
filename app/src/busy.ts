// Whether something runs that a reload of the page would cut off: an export, an import, a scan or the music.
let running = 0;

/** It counts as running until the returned function is called. */
export function busy(): () => void {
  let ended = false;
  running++;
  return () => {
    if (!ended) running--;
    ended = true;
  };
}

export const isBusy = () => running > 0;
