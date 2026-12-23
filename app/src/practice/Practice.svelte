<!-- The practice screen: the sheet, the names of the notes, the keyboard and the controls. -->
<script lang="ts">
  import {onDestroy, untrack} from "svelte";
  import {AudioOutput} from "../player/audio.ts";
  import {Player} from "../player/player.svelte.ts";
  import type {Settings} from "../settings/settings.svelte.ts";
  import Controls from "./Controls.svelte";
  import Keyboard from "./Keyboard.svelte";
  import {keysFor} from "./keyboard.ts";
  import NoteRows from "./NoteRows.svelte";
  import type {Practice} from "./practice.svelte.ts";
  import Sheet from "./Sheet.svelte";

  const {practice, settings}: {practice: Practice; settings: Settings} = $props();

  const player = untrack(() => new Player(practice, new AudioOutput("sounds/")));  // the screen is for one piece
  onDestroy(() => player.close());

  const style = $derived(settings.names === "auto" ? "plain" : settings.names);
  const notes = $derived(practice.timeline.notes);
  const whiteKeys = $derived(keysFor(notes).filter(key => !key.black).length);
  // without the piano both hands are still stepped, but not shown
  const rows = $derived(practice.rows.filter(row => practice.piano || row.startsWith("V")));

  function onkeydown(event: KeyboardEvent) {
    if (event.ctrlKey || event.altKey || event.metaKey || event.shiftKey) return;
    if (event.target instanceof HTMLInputElement || event.target instanceof HTMLSelectElement) return;  // they use the arrows too
    if (event.key === "ArrowRight") player.forward();
    else if (event.key === "ArrowLeft") player.back();
    else return;
    event.preventDefault();  // else the sheet scrolls too
  }
</script>

<svelte:window {onkeydown} />

<main style:--white-keys={whiteKeys}>
  <header>
    <h1>{practice.piece.title}</h1>
    {#if practice.piece.composer}<small>{practice.piece.composer}</small>{/if}
  </header>
  <Sheet {practice} />
  {#if rows.length}<NoteRows {rows} step={practice.step} {style} />{/if}
  {#if practice.piano}<Keyboard {notes} step={practice.step} {style} />{/if}
  <Controls {practice} {player} />
</main>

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
    align-items: baseline;
    gap: 12px;
    padding: 12px var(--side);
    border-bottom: 1px solid var(--line);
    background: var(--surface);
  }
  h1, small { overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
  h1 { margin: 0; font-size: 19px; line-height: 1.3; }
  small { color: var(--quiet); font-size: 14px; }

  @media (max-width: 640px) {
    main { --keyboard-height: 84px; }
    header { padding-block: 8px; }
    h1 { font-size: 17px; }
  }
</style>
