<!-- The button that switches playing along on and off, with an arrow that opens what belongs to it. On a phone it only opens the menu, and the switch is there. -->
<script lang="ts">
  import Menu from "../Menu.svelte";
  import MenuChoice from "../MenuChoice.svelte";
  import type {Midi} from "../midi/midi.svelte.ts";
  import Icon from "../practice/Icon.svelte";
  import {phone} from "../practice/phone.ts";
  import type {Settings} from "../settings/settings.svelte.ts";
  import SplitButton from "../SplitButton.svelte";
  import {language, t} from "../text/i18n.svelte.ts";
  import {fullName, type NameStyle} from "../text/names.ts";
  import {spelled} from "../text/spelled.ts";
  import type {PlayAlong} from "./along.svelte.ts";

  interface Props { along: PlayAlong; midi: Midi; settings: Settings; style: NameStyle; fifths: number }  // the key, for the names of the notes
  const {along, midi, settings, style, fifths}: Props = $props();

  const id = $props.id();
  let menu: Menu;

  const found = $derived.by(() => {
    if (midi.names.length) return t("Connected: {names}", {names: midi.names.join(", ")});
    if (!along.on) return t("The app asks for your MIDI keyboard once you play along.");
    return along.message ? t(along.message.text, along.message.values) : "";
  });

  function toggle() {
    along.on = !along.on;
    if (phone.current) menu.close();
  }
</script>

<span class="along">
{#if phone.current}
  <button class={{on: along.on}} data-tour="along" aria-label={along.on ? t("Play along: on") : t("Play along")} title={t("Play along")} aria-haspopup="menu" popovertarget={id}><Icon name="midi" /></button>
{:else}
  <SplitButton on={along.on} label={t("Play along")} title={t("Play along on a MIDI keyboard: the band waits for the right keys (A)")} tour="along" menu={id}
    menuLabel={t("Choices for playing along")} onclick={toggle}><Icon name="midi" /></SplitButton>
{/if}
{#if settings.ownNames && along.pressed.length}<span class="pressed">{along.pressed.map(key => fullName(spelled(key, fifths), style, language())).join(" ")}</span>{/if}
</span>

<Menu {id} bind:this={menu} label={t("Choices for playing along")}>
  {#if phone.current}<MenuChoice several checked={along.on} onclick={toggle}>{t("Play along")}</MenuChoice>{/if}
  {#if along.hasOther}<MenuChoice several checked={settings.others} onclick={() => settings.others = !settings.others}>{t("The app plays the other hand")}</MenuChoice>{/if}
  <MenuChoice several checked={settings.ownSound} onclick={() => settings.ownSound = !settings.ownSound}>{t("My keys sound in the app")}</MenuChoice>
  <MenuChoice several checked={settings.ownNames} onclick={() => settings.ownNames = !settings.ownNames}>{t("Show the names of my keys")}</MenuChoice>
  <p>{found}</p>
</Menu>

<style>
  .along { position: relative; display: inline-flex; }
  .pressed { position: absolute; z-index: 3; bottom: calc(100% + 6px); left: 50%; max-width: 240px; overflow: hidden; padding: 4px 10px; border-radius: 8px; background: var(--text); color: #fff;
    font-weight: 700; white-space: nowrap; text-overflow: ellipsis; transform: translateX(-50%); pointer-events: none; }  /* above everything, so that nothing moves */
  button { display: inline-flex; align-items: center; justify-content: center; width: 44px; padding: 0; border-style: dashed; background: none; color: var(--quiet); }
  button.on { border: 1px solid var(--text); background: var(--text); color: #fff; }
  p { margin: 6px 0 0; padding: 8px 8px 4px; border-top: 1px solid var(--line); color: var(--quiet); font-size: 14px; overflow-wrap: anywhere; }
</style>
