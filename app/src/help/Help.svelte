<!-- The help button with its window. -->
<script lang="ts">
  import Dialog from "../Dialog.svelte";
  import {t} from "../text/i18n.svelte.ts";
  import type {Topic} from "./topics.ts";

  const {topics, startTour}: {topics: Topic[]; startTour: (id?: string) => void} = $props();

  let help: Dialog;

  const keys = $derived([
    [t("Right arrow or Page Down"), t("Step forward")],
    [t("Left arrow or Page Up"), t("Step back")],
    [t("Space bar"), t("Play or pause")],
    ["L", t("Repeat a passage")],
    ["H", t("Both hands, right or left")],
    ["K", t("Show or hide the piano")],
    ["V", t("Show or hide the voice")],
    ["M", t("Sound of the notes on or off")],
    ["T", t("Metronome on or off")],
    ["P", t("Sustain pedal on or off")],
  ]);

  function start(id?: string) {
    help.close();
    startTour(id);
  }
</script>

<button class="help" data-tour="help" aria-label={t("Help")} title={t("Help")} onclick={() => help.open()}>?</button>

<Dialog bind:this={help} title={t("Help")}>
  <button class="start" onclick={() => start()}>{t("Start the tour")}</button>
  <h3>{t("Or choose a topic")}</h3>
  <ul class="topics">
    {#each topics as {id, title} (id)}<li><button onclick={() => start(id)}>{t(title)}</button></li>{/each}
  </ul>
  <h3>{t("Keys")}</h3>
  <table>
    <tbody>
      {#each keys as [key, does]}<tr><th scope="row">{key}</th><td>{does}</td></tr>{/each}
    </tbody>
  </table>
  <h3>{t("What it can't do yet")}</h3>
  <ul>
    <li>{t("Jumps such as D.S., D.C. and coda aren't followed.")}</li>
    <li>{t("Scanning your own sheets comes later.")}</li>
    <li>{t("The piano is the only instrument so far.")}</li>
  </ul>
</Dialog>

<style>
  .help { width: 48px; padding: 0; font-size: 20px; font-weight: 700; }
  .start { border-color: var(--text); background: var(--text); color: #fff; }
  h3 { margin: 18px 0 6px; font-size: 16px; }
  ul { margin: 0; padding-left: 20px; }
  .topics { display: flex; flex-wrap: wrap; gap: 6px; padding: 0; list-style: none; }
  table { border-collapse: collapse; }
  th, td { padding: 4px 16px 4px 0; text-align: left; vertical-align: top; }
  tr + tr { border-top: 1px solid var(--line); }
</style>
