// The size of files, in words for people.
import {language} from "../text/i18n.svelte.ts";

/** Rounded up, at least 1 MB. */
export function sizeText(bytes: number): string {
  const [unit, size] = bytes < 1e9 ? ["megabyte", Math.max(1, Math.ceil(bytes / 1e6))] : ["gigabyte", bytes / 1e9];
  return new Intl.NumberFormat(language(), {style: "unit", unit, maximumFractionDigits: size < 10 ? 1 : 0}).format(size);
}
