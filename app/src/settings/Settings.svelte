<!-- The settings button with its menu. -->
<script lang="ts">
  import type {Component} from "svelte";
  import Dialog from "../Dialog.svelte";
  import Icon from "../practice/Icon.svelte";
  import type {Order} from "../timeline/steps.ts";
  import {language, t, type LanguageChoice} from "../text/i18n.svelte.ts";
  import {styleFor, type NameStyle} from "../text/names.ts";
  import type {Settings} from "./settings.svelte.ts";

  const {settings}: {settings: Settings} = $props();

  let about: Dialog;
  let About = $state.raw<Component>(), missing = $state(false);

  /** The licence texts are large and rarely read, so they are loaded only now. */
  async function openAbout() {
    missing = false;
    about.open();
    try {
      About ??= (await import("./About.svelte")).default;
    } catch (error) {
      console.error(error);
      missing = true;
    }
  }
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
  <button onclick={openAbout}>{t("About and licences")}</button>
  <!-- inside the menu, so that the menu stays open and gets the focus back -->
  <Dialog bind:this={about} title={t("About SheetCursor")}>
    {#if About}<About />
    {:else if missing}<p role="alert">{t("This could not be loaded. Check the connection, then reload this page.")}</p>
    {:else}<p>{t("Loading…")}</p>{/if}
  </Dialog>
</div>

<style>
  button[popovertarget] { display: inline-flex; align-items: center; justify-content: center; width: 48px; padding: 0; }
  #settings {
    position: absolute;  /* scrolls with the library */
    inset: var(--menu-top, 62px) var(--side) auto auto;  /* below its button */
    width: min(300px, 100vw - 2 * var(--side));
    padding: 16px;
  }
  @media (width < 680px), (height < 500px) {
    #settings { top: var(--menu-top, 50px); }
  }
  #settings:popover-open { display: grid; gap: 12px; }
  label { display: grid; gap: 4px; color: var(--quiet); font-size: 14px; }
  p { margin: 0; }
  select { width: 100%; color: var(--text); font-size: 16px; }
</style>
