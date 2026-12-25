// Why reading paused though no page is to blame, in words for people, and what they can do.
import type {Queue} from "../scanner/queue.svelte.ts";
import {t} from "../text/i18n.svelte.ts";
import {reasonFor} from "./problem.ts";
import {StorageError} from "./types.ts";

export interface Action { text: string; run: () => void }

export function troubleOf(queue: Queue): {text: string; action: Action} {
  const action = queue.problem === "outdated" ? {text: t("Reload"), run: () => location.reload()} : {text: t("Try again"), run: () => void queue.again()};
  return {text: textOf(queue), action};
}

function textOf({problem, storageError, kept}: Queue): string {
  if (problem === "download" && !kept) return t("The download did not finish. Check the connection.");
  if (problem === "download") return t("The download did not finish. Check the connection. What has arrived is kept.");
  if (problem === "outdated") return t("The app was updated. Reload this page to go on reading.");
  if (problem === "silent") return t("The scanner doesn't answer. Try again. If that doesn't help, close other tabs and apps.");
  if (problem === "memory") return t("There was too little memory to start reading. Close other tabs and apps.");
  if (problem !== "storage") return t("Reading could not start.");
  const kind = storageError instanceof StorageError ? storageError.kind : "failed";
  if (kind === "full") return t("There was not enough space to keep the notes of the page that was just read. Free some, then try again.");
  return kind === "blocked" ? reasonFor(storageError) : t("The notes of the page that was just read could not be kept.");
}
