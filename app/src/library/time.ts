// How long reading still takes, in words for people. It is an estimate, so only in minutes.
import {t} from "../text/i18n.svelte.ts";

/** `long`: the page takes much longer than expected, so nobody can tell. */
export function timeText({secondsLeft, long}: {secondsLeft: number; long: boolean}): string {
  if (long) return t("This page takes a while on this device. You can wait or stop.");
  const minutes = Math.round(secondsLeft / 60);
  if (secondsLeft < 60) return t("Less than a minute left");
  return minutes === 1 ? t("About 1 minute left") : t("About {n} minutes left", {n: minutes});
}
