// Why a change was not stored, in words for people.
import {t} from "../text/i18n.svelte.ts";
import {sizeText} from "./size.ts";
import {StorageError} from "./types.ts";

export function reasonFor(error: unknown): string {
  const kind = error instanceof StorageError ? error.kind : "failed";
  if (kind === "full" && (error as StorageError).needed) {
    const size = sizeText((error as StorageError).needed!);
    return t("There is not enough space on this device. About {size} is needed. Nothing was changed.", {size});
  }
  if (kind === "full") return t("There is not enough space on this device. Nothing was changed.");
  if (kind === "blocked") return t("A newer version of SheetCursor is open in another tab. Reload this page, then try again.");
  return t("That didn't work. Nothing was changed.");
}
