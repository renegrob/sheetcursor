<!-- The button that shows and hides what belongs to the instrument, with an arrow that opens the choice of instrument and sound. -->
<script lang="ts">
  import Menu from "../Menu.svelte";
  import MenuChoice from "../MenuChoice.svelte";
  import SplitButton from "../SplitButton.svelte";
  import Icon from "../practice/Icon.svelte";
  import type {Practice} from "../practice/practice.svelte.ts";
  import {language, t} from "../text/i18n.svelte.ts";
  import {isKept} from "../player/recordings.ts";
  import {VOICINGS} from "../player/voicings.ts";
  import {INSTRUMENTS, SOUNDS, type SoundId} from "./instruments.ts";

  const {practice}: {practice: Practice} = $props();
  const instrument = $derived(practice.instrument);

  // which sounds still have to be downloaded, looked up as the menu opens
  let toLoad = $state.raw<ReadonlySet<SoundId>>(new Set());
  async function look() {
    const sounds = instrument.sounds, kept = await Promise.all(sounds.map(sound => isKept(sound)));
    toLoad = new Set(sounds.filter((_, i) => !kept[i]));
  }

  const id = $props.id();
  let menu: Menu;

  function choose(change: () => void) {
    change();
    menu.close();
  }
</script>

<SplitButton on={practice.instrumentShown} label={t(instrument.name)} title={t(instrument.toggle)} tour="instrument" menu={id}
  menuLabel={t("Instrument and sound")} onclick={practice.hasInstrument ? () => practice.instrumentShown = !practice.instrumentShown : undefined}>
  <Icon name={instrument.icon} /><span class="word">{t(instrument.row)}</span>
</SplitButton>

<Menu {id} bind:this={menu} label={t("Instrument and sound")} onopen={look}>
  <div role="group" aria-label={t("Instrument")}>
    <p aria-hidden="true">{t("Instrument")}</p>
    {#each Object.values(INSTRUMENTS) as {id, name} (id)}
      <MenuChoice checked={id === instrument.id} onclick={() => choose(() => practice.setInstrument(id))}>{t(name)}</MenuChoice>
    {/each}
  </div>
  {#if practice.choices.length}
    <div role="group" aria-label={t("Which line do you play?")}>
      <p aria-hidden="true">{t("Which line do you play?")}</p>
      {#each practice.choices as {line, tab} (line)}
        <MenuChoice checked={line === practice.played} onclick={() => choose(() => practice.played = line)}>{tab ? t("Line {number}: fret numbers", {number: line}) : t("Line {number}: notes", {number: line})}</MenuChoice>
      {/each}
    </div>
  {/if}
  {#if instrument.sounds.length > 1}
    <div role="group" aria-label={t("Sound")}>
      <p aria-hidden="true">{t("Sound")}</p>
      {#each instrument.sounds.map(id => ({id, ...SOUNDS[id]})) as sound (sound.id)}
        <MenuChoice checked={sound.id === practice.soundId} onclick={() => choose(() => practice.soundId = sound.id)}>{t(sound.name)}{#if toLoad.has(sound.id)}<small>{t("{size} MB to download", {size: VOICINGS[sound.id].size!.toLocaleString(language())})}</small>{/if}</MenuChoice>
      {/each}
    </div>
  {/if}
  {#if instrument.view === "neck" && practice.played === 1}<p class="remark">{t("The places on the neck are a suggestion and can differ from the tablature.")}</p>{/if}
</Menu>

<style>
  div + div, .remark { margin-top: 6px; border-top: 1px solid var(--line); }
  p { margin: 0; padding: 4px 8px 6px; color: var(--quiet); font-size: 14px; }
  .remark { padding-top: 8px; }
  small { margin-left: auto; color: var(--quiet); font-size: 13px; font-weight: 400; }
</style>
