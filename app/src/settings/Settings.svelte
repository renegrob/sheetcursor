<!-- The settings button with its menu. -->
<script lang="ts">
  import Dialog from "../Dialog.svelte";
  import Icon from "../practice/Icon.svelte";
  import type {Order} from "../timeline/steps.ts";
  import {language, t, type LanguageChoice} from "../text/i18n.svelte.ts";
  import {styleFor, type NameStyle} from "../text/names.ts";
  import About from "./About.svelte";
  import type {Settings} from "./settings.svelte.ts";

  const {settings}: {settings: Settings} = $props();

  let about: Dialog;
</script>

<button data-tour="settings" aria-label={t("Settings")} title={t("Settings")} popovertarget="settings"><Icon name="settings" /></button>

<div id="settings" popover role="group" aria-label={t("Settings")}>
  <label>
    {t("Note names")}
    <select value={styleFor(settings.names, language())} onchange={event => settings.names = event.currentTarget.value as NameStyle}>
      <option value="plain">C, D, E</option>
      <option value="german">{t("German (H, B)")}</option>
      <option value="solfege">{t("Do, Re, Mi (Do = C)")}</option>
    </select>
  </label>
  <label>
    {t("Playing order")}
    <select value={settings.order} onchange={event => settings.order = event.currentTarget.value as Order}>
      <option value="printed">{t("As printed")}</option>
      <option value="repeats">{t("With repeats")}</option>
    </select>
  </label>
  <label>
    {t("Language")}
    <select value={settings.language} onchange={event => settings.language = event.currentTarget.value as LanguageChoice}>
      <option value="auto">{t("Automatic")}</option>
      <option value="en" lang="en">English</option>
      <option value="de" lang="de">Deutsch</option>
      <option value="fr" lang="fr">Français</option>
      <option value="it" lang="it">Italiano</option>
    </select>
  </label>
  <button onclick={() => about.open()}>{t("About and licences")}</button>
  <!-- inside the menu, so that the menu stays open and gets the focus back -->
  <Dialog bind:this={about} title={t("About SheetCursor")}><About /></Dialog>
</div>

<style>
  button[popovertarget] { display: inline-flex; align-items: center; justify-content: center; width: 48px; padding: 0; }
  #settings {
    inset: 62px var(--side) auto auto;  /* below its button */
    width: min(300px, 100vw - 2 * var(--side));
    padding: 16px;
    border: 1px solid var(--line);
    border-radius: 12px;
    background: var(--surface);
    color: var(--text);
    box-shadow: 0 6px 24px #0003;
  }
  #settings:popover-open { display: grid; gap: 12px; }
  label { display: grid; gap: 4px; color: var(--quiet); font-size: 14px; }
  select { width: 100%; color: var(--text); font-size: 16px; }
</style>
