<!-- The button of the sustain pedal, with an arrow that opens the choice of when the pedal changes. -->
<script lang="ts">
  import {t} from "../text/i18n.svelte.ts";
  import type {PedalRule} from "../timeline/pedal.ts";
  import Icon from "./Icon.svelte";
  import type {Practice} from "./practice.svelte.ts";

  const {practice}: {practice: Practice} = $props();

  const rules: {value: PedalRule; label: string}[] = $derived([
    ...(practice.timeline.pedal ? [{value: "sheet" as const, label: t("as marked on the sheet")}] : []),
    {value: "harmony", label: t("with the harmony")},
    {value: "bar", label: t("every bar")},
    {value: "bass", label: t("every bar and new bass note")},
  ]);
  const current = $derived(rules.find(rule => rule.value === practice.pedalRule)?.label ?? "");

  const id = $props.id();
  let arrow: HTMLElement, menu: HTMLElement;
  let place = $state.raw({right: 0, bottom: 0});  // of the menu, in pixels from the left and from below

  function onbeforetoggle(event: ToggleEvent) {
    const {right, top} = arrow.getBoundingClientRect();
    if (event.newState === "open") place = {right, bottom: innerHeight - top + 6};
  }
  function ontoggle(event: ToggleEvent) {
    if (event.newState === "open") menu.querySelector<HTMLElement>("[aria-checked=true]")?.focus();
  }

  function choose(rule: PedalRule) {
    practice.pedalRule = rule;
    practice.pedal = true;
    close();
  }
  function close() {
    menu.hidePopover();
    arrow.focus();
  }

  function onkeydown(event: KeyboardEvent) {
    if (event.key === "Tab") return close();  // and on from the arrow
    const items = [...menu.querySelectorAll<HTMLElement>("button")], at = items.indexOf(document.activeElement as HTMLElement);
    const to = {ArrowDown: at + 1, ArrowUp: at - 1, Home: 0, End: -1}[event.key];
    if (to === undefined) return;
    event.preventDefault();  // else the page scrolls
    items.at(to % items.length)?.focus();
  }
</script>

<svelte:window onresize={() => menu.hidePopover()} />

<span class={["split", practice.pedal && "on"]} data-tour="pedal">
  <button aria-label={t("Sustain pedal")} aria-pressed={practice.pedal} title={t("Sustain pedal on or off (P). It changes {rule}.", {rule: current})}
    onclick={() => practice.pedal = !practice.pedal}><Icon name="pedal" /></button>
  <button class="arrow" bind:this={arrow} aria-label={t("When the pedal changes")} title={t("When the pedal changes")}
    aria-haspopup="menu" popovertarget={id}><Icon name="more" /></button>
</span>

<div {id} bind:this={menu} popover role="menu" tabindex="-1" aria-label={t("The pedal changes")}
  style:--right="{place.right}px" style:bottom="{place.bottom}px" {onbeforetoggle} {ontoggle} {onkeydown}>
  <p aria-hidden="true">{t("The pedal changes")}</p>
  {#each rules as {value, label} (value)}
    {const checked = $derived(value === practice.pedalRule)}
    <button role="menuitemradio" aria-checked={checked} tabindex="-1" onclick={() => choose(value)}>
      <span class="tick">{#if checked}<Icon name="tick" />{/if}</span>{label}
    </button>
  {/each}
</div>

<style>
  button { display: inline-flex; align-items: center; justify-content: center; border: 0; background: none; }

  /* one button to the eye; what it looks like belongs to both parts */
  .split { display: inline-flex; border: 1px dashed var(--line); border-radius: 10px; color: var(--quiet); }
  .split.on { border: 1px solid var(--text); background: var(--surface); color: var(--text); }
  .split:hover { border-color: var(--text); }
  .split button { width: 46px; padding: 0; }
  .split .arrow { width: 28px; border-left: 1px solid var(--line); border-radius: 0 9px 9px 0; }
  .arrow :global(svg) { width: 16px; }
  @media (any-pointer: coarse) {
    .split .arrow { width: 44px; }
  }

  @media (width < 360px) {
    .split button { width: 44px; }
  }

  [popover] {
    --width: min(300px, 100vw - 16px);
    inset: auto auto auto clamp(8px, var(--right) - var(--width), 100vw - var(--width) - 8px);
    width: var(--width);
    padding: 12px 8px 8px;
  }
  p { margin: 0; padding: 0 8px 6px; color: var(--quiet); font-size: 14px; }
  [popover] button { width: 100%; justify-content: start; gap: 8px; padding: 4px 8px; line-height: 1.25; text-align: left; }
  [popover] button:hover, [popover] button:focus { background: var(--panel); }
  [popover] button:focus-visible { outline-offset: -3px; }
  [aria-checked="true"] { font-weight: 700; }
  .tick { flex: none; width: 24px; height: 24px; }
</style>
