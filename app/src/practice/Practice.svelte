<!-- The practice screen: the sheet, the names of the notes, the keyboard and the controls. -->
<script lang="ts">
  import {onDestroy, untrack} from "svelte";
  import Help from "../help/Help.svelte";
  import TourCard from "../help/Tour.svelte";
  import {Tour} from "../help/tour.svelte.ts";
  import Welcome from "../help/Welcome.svelte";
  import {AudioOutput} from "../player/audio.ts";
  import {Player} from "../player/player.svelte.ts";
  import SettingsMenu from "../settings/Settings.svelte";
  import type {Settings} from "../settings/settings.svelte.ts";
  import {language} from "../text/i18n.svelte.ts";
  import {styleFor} from "../text/names.ts";
  import Controls from "./Controls.svelte";
  import Keyboard from "./Keyboard.svelte";
  import {keysFor} from "./keyboard.ts";
  import {onKey} from "./keys.ts";
  import NoteRows from "./NoteRows.svelte";
  import type {Practice} from "./practice.svelte.ts";
  import Sheet from "./Sheet.svelte";

  const {practice, settings}: {practice: Practice; settings: Settings} = $props();

  const player = untrack(() => new Player(practice, new AudioOutput("sounds/")));  // the screen is for one piece
  const tour = untrack(() => new Tour(practice, player));
  onDestroy(() => { tour.stop(); player.close(); });

  const style = $derived(styleFor(settings.names, language()));
  const notes = $derived(practice.timeline.notes);
  const whiteKeys = $derived(keysFor(notes).filter(key => !key.black).length);
  // without the piano both hands are still stepped, but not shown
  const rows = $derived(practice.rows.filter(row => practice.piano || row.startsWith("V")));

  function startTour(id?: string) {
    settings.welcomed = true;
    tour.start(id);
  }

  /** A tap on the sheet. Where it goes was worked out before the end of the tour can move the sheet. */
  function goTo(page: number, x: number, y: number) {
    tour.stop();
    practice.goTo(page, x, y);
  }

  const onkey = (event: KeyboardEvent) => onKey(event, practice, player);
</script>

<svelte:window onkeydown={onkey} onkeyup={onkey} />

<main style:--white-keys={whiteKeys}>
  <div>
    <header>
      <div>
        <h1>{practice.piece.title}</h1>
        {#if practice.piece.composer}<small>{practice.piece.composer}</small>{/if}
      </div>
      <Help topics={tour.topics} {startTour} />
      <SettingsMenu {settings} />
    </header>
    {#if !settings.welcomed}<Welcome start={() => startTour()} close={() => settings.welcomed = true} />{/if}
  </div>
  <Sheet {practice} ongoto={goTo} />
  {#if rows.length}<NoteRows {rows} step={practice.step} {style} />{/if}
  {#if practice.piano}<Keyboard {notes} step={practice.step} {style} />{/if}
  <Controls {practice} {player} />
</main>
{#if tour.topic}<TourCard {tour} topic={tour.topic} />{/if}

<style>
  main {
    --side: max(16px, 2vw);
    --keyboard-height: clamp(84px, 17vh, 150px);
    --keyboard-width: calc(var(--white-keys) * var(--keyboard-height) / 4.5);  /* a white key is 4.5 times as long as wide */
    height: 100dvh;
    display: grid;
    grid-template-columns: minmax(0, 1fr);
    grid-template-rows: auto minmax(120px, 1fr);  /* the rows below come and go, and are as high as they need */
  }
  header {
    display: flex;
    align-items: center;
    gap: 8px;
    padding: 8px var(--side);
    border-bottom: 1px solid var(--line);
    background: var(--surface);
  }
  header > div { flex: 1; min-width: 0; display: flex; align-items: baseline; gap: 12px; }
  h1, small { overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
  h1 { margin: 0; font-size: 19px; line-height: 1.3; }
  small { color: var(--quiet); font-size: 14px; }

  @media (max-width: 640px) {
    main { --keyboard-height: 84px; }
    h1 { font-size: 17px; }
  }
</style>
