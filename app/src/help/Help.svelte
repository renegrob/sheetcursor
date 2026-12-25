<!-- The help button with its window. -->
<script lang="ts">
  import {tick} from "svelte";
  import Dialog from "../Dialog.svelte";
  import BringBack from "../library/BringBack.svelte";
  import type {Library} from "../library/library.svelte.ts";
  import {EXAMPLE} from "../library/types.ts";
  import Offline from "../offline/Offline.svelte";
  import {t} from "../text/i18n.svelte.ts";
  import Answers from "./Answers.svelte";
  import type {Topic} from "./topics.ts";

  interface Props {
    topics: Topic[];
    startTour: (id?: string) => void;
    library?: Library;  // where no piece is open: the tour then needs the example
    canTour?: boolean;
  }
  const {topics, startTour, library, canTour = true}: Props = $props();

  let help: Dialog, offline: Offline, first = $state<HTMLElement>();

  const keys = $derived([
    [t("Right arrow or Page Down"), t("Step forward")],
    [t("Left arrow or Page Up"), t("Step back")],
    [t("Space bar"), t("Play or pause")],
    ["L", t("Repeat a passage")],
    ["H", t("Both hands, right or left")],
    ["K", t("Show or hide the instrument")],
    ["V", t("Show or hide the voice")],
    ["1 – 9", t("Show or hide a line of tablature")],
    ["M", t("Sound of the notes on or off")],
    ["T", t("Metronome on or off")],
    ["P", t("Sustain pedal on or off")],
    ["A", t("Play along on or off")],
    ["E", t("Correct notes")],
  ]);

  function open() {
    help.open();
    void offline.look();
  }
  function start(id?: string) {
    help.close();
    startTour(id);
  }
</script>

<button class="help" data-tour="help" aria-label={t("Help")} title={t("Help")} onclick={open}>?</button>

<Dialog bind:this={help} title={t("Help")}>
  {#if canTour}
    <button class="main" bind:this={first} onclick={() => start()}>{t("Start the tour")}</button>
    <h3>{t("Or choose a topic")}</h3>
    <ul class="topics">
      {#each topics as {id, title} (id)}<li><button onclick={() => start(id)}>{t(title)}</button></li>{/each}
    </ul>
  {:else if library?.pieces.some(piece => piece.id === EXAMPLE)}
    <p>{t("The tour needs the example with its own page first.")}</p>
  {:else if library}
    <p>{t("The tour shows everything with the example, which is not in your library.")}</p>
    <BringBack {library} onback={() => tick().then(() => first?.focus())} />
  {/if}
  <h3>{t("Good to know")}</h3>
  <Answers />
  <details>
    <summary>{t("Without internet")}</summary>
    <Offline bind:this={offline} />
  </details>
  <details>
    <summary>{t("Keys while you practise")}</summary>
    <table>
      <tbody>
        {#each keys as [key, does]}<tr><th scope="row">{key}</th><td>{does}</td></tr>{/each}
      </tbody>
    </table>
  </details>
</Dialog>

<style>
  .help { width: 48px; padding: 0; font-size: 20px; font-weight: 700; }
  p { margin: 0 0 10px; }
  h3 { margin: 18px 0 6px; font-size: 16px; }
  ul { margin: 0; padding-left: 20px; }
  .topics { display: flex; flex-wrap: wrap; gap: 6px; padding: 0; list-style: none; }
  table { border-collapse: collapse; }
  th, td { padding: 4px 16px 4px 0; text-align: left; vertical-align: top; }
  tr + tr { border-top: 1px solid var(--line); }
</style>
