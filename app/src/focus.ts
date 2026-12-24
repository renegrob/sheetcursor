import {tick} from "svelte";

/** After the button that was pressed has gone: the focus goes to the first of these that is in `within`. */
export async function refocus(within: Element | null | undefined, ...selectors: string[]) {
  await tick();
  const at = document.activeElement;
  if (at !== document.body && !at?.matches("dialog, :disabled")) return;  // the user went on elsewhere
  selectors.map(selector => within?.querySelector<HTMLElement>(selector)).find(found => found)?.focus();
}
