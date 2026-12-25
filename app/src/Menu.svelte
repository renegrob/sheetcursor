<!-- A menu that opens from the button with its id as `popovertarget`, on the side with more room. Its buttons have the role menuitem or menuitemradio. -->
<script lang="ts">
  import type {Snippet} from "svelte";

  const {id, label, onopen, children}: {id: string; label: string; onopen?: () => void; children: Snippet} = $props();

  const GAP = 6;  // pixels between the button and the menu
  let menu: HTMLElement;
  let top = 0;  // of the button, when the menu opened
  let place = $state.raw({right: 0, top: "auto", bottom: "auto", room: 0});

  const opener = () => document.querySelector<HTMLElement>(`[popovertarget="${id}"]`)!;

  function onbeforetoggle(event: ToggleEvent) {
    if (event.newState !== "open") return;
    onopen?.();
    const {right, bottom, top: buttonTop} = opener().getBoundingClientRect(), below = innerHeight - bottom;
    top = buttonTop;
    const above = top > below, room = Math.max(top, below) - 2 * GAP;
    place = {right, room, top: above ? "auto" : `${bottom + GAP}px`, bottom: above ? `${innerHeight - top + GAP}px` : "auto"};
  }
  function ontoggle(event: ToggleEvent) {
    if (event.newState === "open") (menu.querySelector<HTMLElement>("[aria-checked=true]") ?? menu.querySelector("button"))?.focus();
  }

  /** The menu stays where it is, so it goes when its button moves away. The event may still tell of scrolling before it opened. */
  function onscroll() {
    if (menu.matches(":popover-open") && Math.abs(opener().getBoundingClientRect().top - top) > 1) menu.hidePopover();
  }

  export function close() {
    menu.hidePopover();
    opener().focus();
  }

  function onkeydown(event: KeyboardEvent) {
    if (event.key === "Tab") return close();  // and on from the button
    const items = [...menu.querySelectorAll<HTMLElement>("button")], at = items.indexOf(document.activeElement as HTMLElement);
    const to = {ArrowDown: at + 1, ArrowUp: at - 1, Home: 0, End: -1}[event.key];
    if (to === undefined) return;
    event.preventDefault();  // else the page scrolls
    items.at(to % items.length)?.focus();
  }
</script>

<svelte:window onresize={() => menu.hidePopover()} />
<svelte:document {onscroll} />

<div {id} bind:this={menu} popover role="menu" tabindex="-1" aria-label={label} style:--right="{place.right}px"
  style:top={place.top} style:bottom={place.bottom} style:max-height="{place.room}px" {onbeforetoggle} {ontoggle} {onkeydown}>
  {@render children()}
</div>

<style>
  div {
    --width: min(300px, 100vw - 16px);
    inset: auto auto auto clamp(8px, var(--right) - var(--width), 100vw - var(--width) - 8px);
    width: var(--width);
    padding: 8px;
  }
  div :global(button) {
    display: flex;
    align-items: center;
    justify-content: start;
    gap: 8px;
    width: 100%;
    padding: 4px 8px;
    border: 0;
    background: none;
    line-height: 1.25;
    text-align: left;
  }
  div :global(button:hover), div :global(button:focus) { background: var(--panel); }
  div :global(button:focus-visible) { outline-offset: -3px; }
</style>
