<!-- The button of the sustain pedal, with an arrow that opens the choice of when the pedal changes. -->
<script lang="ts">
  import Menu from "../Menu.svelte";
  import MenuChoice from "../MenuChoice.svelte";
  import SplitButton from "../SplitButton.svelte";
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

<SplitButton on={practice.pedal} label={t("Sustain pedal")} title={t("Sustain pedal on or off (P). It changes {rule}.", {rule: current})}
  tour="pedal" menu={id} menuLabel={t("When the pedal changes")} onclick={() => practice.pedal = !practice.pedal}><Icon name="pedal" /></SplitButton>

<Menu {id} bind:this={menu} label={t("The pedal changes")}>
  <p aria-hidden="true">{t("The pedal changes")}</p>
  {#each rules as {value, label} (value)}
    <MenuChoice checked={value === practice.pedalRule} onclick={() => choose(value)}>{label}</MenuChoice>
  {/each}
</Menu>

<style>
  p { margin: 0; padding: 4px 8px 6px; color: var(--quiet); font-size: 14px; }
</style>
