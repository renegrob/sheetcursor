<!-- The practice screen: the sheet, the names of the notes, the keyboard or neck and the controls. -->
<script lang="ts">
  import {onDestroy, onMount, untrack, type Snippet} from "svelte";
  import Help from "../help/Help.svelte";
  import TourCard from "../help/Tour.svelte";
  import {Tour} from "../help/tour.svelte.ts";
  import Neck from "../instruments/Neck.svelte";
  import {columnsOf, fretsShown, placesFor} from "../instruments/neck.ts";
  import {AudioOutput} from "../player/audio.ts";
  import {Player} from "../player/player.svelte.ts";
  import SettingsMenu from "../settings/Settings.svelte";
  import type {Settings} from "../settings/settings.svelte.ts";
  import {language, t} from "../text/i18n.svelte.ts";
  import {styleFor} from "../text/names.ts";
  import Controls from "./Controls.svelte";
  import Icon from "./Icon.svelte";
  import Keyboard from "./Keyboard.svelte";
  import {keysFor} from "./keyboard.ts";
  import {onKey} from "./keys.ts";
  import NoteRows from "./NoteRows.svelte";
  import {phone} from "./phone.ts";
  import type {Gap, Practice} from "./practice.svelte.ts";
  import Sheet from "./Sheet.svelte";

  interface Props {
    practice: Practice;
    settings: Settings;
    unchecked: ReadonlySet<string>;  // the ids of the pages that nobody has compared with the paper
    doubtful?: ReadonlySet<string>;  // and of those that were probably not read well
    gap?: Snippet<[Gap]>;  // what stands in the place of a page that isn't ready
    check: (page: string) => void;
    topic?: string | null;  // of the tour to start with, "" for its beginning
  }
  const {practice, settings, unchecked, doubtful = new Set(), gap, check, topic = null}: Props = $props();

  const player = untrack(() => new Player(practice, new AudioOutput("sounds/")));  // the screen is for one piece
  const tour = untrack(() => new Tour(practice, player));
  onDestroy(() => { tour.stop(); player.close(); });

  onMount(() => { if (topic !== null) tour.start(topic); });

  const pageIndex = $derived(practice.line?.page ?? 0), page = $derived(practice.piece.pages[pageIndex].id);
  const several = $derived(practice.piece.pages.length + (practice.piece.gaps?.length ?? 0) > 1);
  const style = $derived(styleFor(settings.names, language()));
  const number = $derived(practice.piece.pages[pageIndex].number ?? pageIndex + 1);

  // The keys stay where they are when a page joins, until the place gets there.
  let covered = $state.raw<ReadonlySet<string>>(new Set());
  $effect.pre(() => {
    if (!covered.has(page)) covered = new Set(untrack(() => practice.piece.pages).map(page => page.id));
  });
  const coveredNotes = $derived(practice.timeline.notes.filter(note => covered.has(practice.piece.pages[practice.timeline.bars[note.bar].page].id)));
  const notes = $derived(phone.current ? practice.lineNotes : coveredNotes);  // whose octaves the keyboard shows
  const places = $derived(practice.instrument.view === "neck" ? placesFor(practice.timeline.notes, practice.instrument.lower) : null);  // once for the whole piece
  const neck = $derived.by(() => {
    if (!places) return null;
    const {lower} = practice.instrument;
    return {places, lower, frets: fretsShown(notes.flatMap(note => places.get(note.id) ?? []), phone.current)};
  });
  const whiteKeys = $derived(keysFor(notes).filter(key => !key.black).length);
  // without the piano both hands are still stepped, but not shown
  const rows = $derived(practice.rows.filter(row => practice.instrumentShown || row.startsWith("V")));

  // The button to mark the page goes when that is done, or the music reaches another page. The focus goes on to the next one.
  $effect.pre(() => {
    if (!unchecked.has(page) && document.activeElement?.matches(".check")) document.querySelector<HTMLElement>("[data-tour=help]")?.focus();
  });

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

<main style:--white-keys={whiteKeys} style:--columns={neck && columnsOf(neck.frets)} class={[neck && "with-neck"]}>
  <header>
    <a class="back" data-tour="library" href="#library" aria-label={t("Back to library")} title={t("Back to library")}><Icon name="library" /><span>{t("Library")}</span></a>
    <div>
      <h1>{practice.piece.title}</h1>
      {#if practice.piece.composer}<small>{practice.piece.composer}</small>{/if}
      {#if unchecked.has(page)}
        {#if doubtful.has(page)}
          <small class="unchecked" title={t("Probably not read well. It may help to take the picture again and add it anew.")}>{t("Page {page}: probably not read well", {page: number})}</small>
        {:else}
          <small class="unchecked">{several ? t("Page {page}: not checked yet", {page: number}) : t("Not checked yet")}</small>
        {/if}
      {/if}
    </div>
    {#if unchecked.has(page)}
      <button class="check" aria-label={t("Mark page as checked")} title={t("Mark page as checked")} onclick={() => check(page)}><Icon name="tick" /><span>{t("Mark page as checked")}</span></button>
    {/if}
    <Help topics={tour.topics} {startTour} />
    <SettingsMenu {settings} />
  </header>
  <Sheet {practice} {player} ongoto={goTo} onpicture={() => player.load()} {gap} />
  <div class="notes">
    {#if rows.length}<NoteRows {rows} step={practice.step} {style} instrument={practice.instrument} />{/if}
    {#if practice.instrumentShown}
      {#if neck}<Neck {...neck} step={practice.step} {style} />{:else}<Keyboard {notes} step={practice.step} {style} />{/if}
    {/if}
  </div>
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
    grid-template-rows: auto minmax(max(120px, 25dvh), 1fr);  /* the rows below come and go, and are as high as they need */
  }
  main.with-neck { --neck-height: clamp(126px, 20vh, 168px); --keyboard-width: calc(var(--columns) * 48px); }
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
  .back, .check { flex: none; display: inline-flex; align-items: center; min-height: 44px; border-radius: 10px; }
  .back { gap: 2px; margin-left: -8px; padding: 0 10px 0 4px; color: var(--text); text-decoration: none; }
  .back:hover { background: var(--panel); }
  .check { gap: 6px; }
  .unchecked { flex: none; margin-left: auto; color: var(--warning); }

  @media (width < 1100px) {
    .check { justify-content: center; width: 48px; padding: 0; }
    .check span { display: none; }
  }
  @media (width < 680px), (height < 500px) {
    main { --side: 8px; --keyboard-height: clamp(72px, 30vh - 110px, 150px); grid-template-rows: auto minmax(25dvh, 1fr); }
    header { padding-block: 2px; }
    header > div { flex-direction: column; gap: 0; }
    h1 { max-width: 100%; font-size: 17px; }
    small { max-width: 100%; font-size: 13px; line-height: 1.3; }
    .back { justify-content: center; width: 44px; margin-left: -4px; padding: 0; }
    .back span { display: none; }
    .unchecked { margin-left: 0; }
    small:has(+ .unchecked) { display: none; }  /* there is room for one line below the title */
  }
  @media (height < 600px) and (width < 560px) {
    main { --keyboard-height: 64px; }
    main.with-neck { --neck-height: 112px; }
  }
  @media (height < 500px) and (width >= 560px) {
    main { --keyboard-height: 76px; }
    main.with-neck { --neck-height: 112px; }
    .notes { display: flex; border-top: 1px solid var(--line); background: var(--surface); }
  }
</style>
