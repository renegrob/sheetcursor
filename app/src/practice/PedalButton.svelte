<!-- The button of the sustain pedal, with an arrow that opens the choice of when the pedal changes. -->
<script lang="ts">
  import Menu from "../Menu.svelte";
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
  let menu: Menu;

  function choose(rule: PedalRule) {
    practice.pedalRule = rule;
    practice.pedal = true;
    menu.close();
  }
</script>

<span class={["split", practice.pedal && "on"]} data-tour="pedal">
  <button aria-label={t("Sustain pedal")} aria-pressed={practice.pedal} title={t("Sustain pedal on or off (P). It changes {rule}.", {rule: current})}
    onclick={() => practice.pedal = !practice.pedal}><Icon name="pedal" /></button>
  <button class="arrow" aria-label={t("When the pedal changes")} title={t("When the pedal changes")}
    aria-haspopup="menu" popovertarget={id}><Icon name="more" /></button>
</span>

<Menu {id} bind:this={menu} label={t("The pedal changes")}>
  <p aria-hidden="true">{t("The pedal changes")}</p>
  {#each rules as {value, label} (value)}
    {const checked = $derived(value === practice.pedalRule)}
    <button role="menuitemradio" aria-checked={checked} tabindex="-1" onclick={() => choose(value)}>
      <span class="tick">{#if checked}<Icon name="tick" />{/if}</span>{label}
    </button>
  {/each}
</Menu>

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

  p { margin: 0; padding: 4px 8px 6px; color: var(--quiet); font-size: 14px; }
  [aria-checked="true"] { font-weight: 700; }
  .tick { flex: none; width: 24px; height: 24px; }
</style>
