<!-- The practice screen: the sheet, the names of the notes, the keyboard or neck and the controls. -->
<script lang="ts">
  import {onDestroy, onMount, tick, untrack, type Snippet} from "svelte";
  import {MediaQuery} from "svelte/reactivity";
  import {PlayAlong} from "../along/along.svelte.ts";
  import Help from "../help/Help.svelte";
  import TourCard from "../help/Tour.svelte";
  import {Tour} from "../help/tour.svelte.ts";
  import Neck from "../instruments/Neck.svelte";
  import {ALL, columnsOf, fretsShown, placesFor} from "../instruments/neck.ts";
  import {Midi} from "../midi/midi.svelte.ts";
  import {AudioOutput} from "../player/audio.ts";
  import {Player} from "../player/player.svelte.ts";
  import SettingsMenu from "../settings/Settings.svelte";
  import type {Settings} from "../settings/settings.svelte.ts";
  import {language, t} from "../text/i18n.svelte.ts";
  import {styleFor} from "../text/names.ts";
  import {doubtsOf, nextDoubt, type Doubt} from "../timeline/doubts.ts";
  import Controls from "./Controls.svelte";
  import EditBar from "./EditBar.svelte";
  import {Editing, type Corrected} from "./editing.svelte.ts";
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
    correct: (pages: Corrected) => void;  // shows the pages with these corrections at once, and stores them
    topic?: string | null;  // of the tour to start with, "" for its beginning
  }
  const {practice, settings, unchecked, doubtful = new Set(), gap, check, correct, topic = null}: Props = $props();

  const output = new AudioOutput("sounds/"), player = untrack(() => new Player(practice, output));  // the screen is for one piece
  const editing = untrack(() => new Editing(practice, (pages, heard) => {
    correct(pages);
    if (heard) void player.strike();
  }));
  const midi = new Midi(), along = untrack(() => new PlayAlong(practice, midi, output, settings, page => !unchecked.has(page)));
  const tour = untrack(() => new Tour(practice, player, editing));
  $effect(() => { if (editing.on) untrack(() => player.pause()); });
  $effect(() => { if (practice.hasInstrument && !practice.instrumentShown) editing.on = false; });  // where a tap gives the pitch
  function endCorrecting() {
    editing.on = false;
    document.querySelector<HTMLElement>("[data-tour=correct]")?.focus();
  }

  onDestroy(() => { tour.stop(); along.close(); player.close(); });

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
    return {places, lower, frets: editing.on ? ALL : fretsShown(notes.flatMap(note => places.get(note.id) ?? []), phone.current)};
  });
  const whiteKeys = $derived(keysFor(notes, editing.on ? 1 : 0).filter(key => !key.black).length);
  // without the piano both hands are still stepped, but not shown
  const rows = $derived(practice.rows.filter(row => practice.instrumentShown || row.startsWith("V")));

  // The button to mark the page goes when that is done, or the music reaches another page. The focus goes on to the next one.
  $effect.pre(() => {
    if (!unchecked.has(page) && document.activeElement?.matches(".check")) document.querySelector<HTMLElement>("[data-tour=help]")?.focus();
  });

  function startTour(id?: string) {
    settings.welcomed = true;
    editing.on = along.on = false;
    tour.start(id);
  }

  /** A tap on the sheet. Where it goes was worked out before the end of the tour can move the sheet. */
  function goTo(page: number, x: number, y: number) {
    tour.stop();
    if (editing.on) editing.goTo(page, x, y);
    else practice.goTo(page, x, y);
  }

  const doubts = $derived(doubtsOf(practice.timeline, index => !unchecked.has(practice.piece.pages[index].id)));
  const doubt = $derived(editing.on ? editing.doubtOf(doubts) : undefined);  // the one that is looked at
  const narrow = new MediaQuery("(width < 680px)");  // no room for them in the top bar
  function goToDoubt(doubt: Doubt) {
    tour.stop();
    editing.goToDoubt(doubt);
  }
  /** The button goes with it, so the focus goes on to the next place, or to the help. */
  async function confirm(doubt: Doubt) {
    editing.confirm(doubt);
    await tick();
    document.querySelector<HTMLElement>(doubts.length ? ".doubts" : "[data-tour=help]")?.focus();
  }

  const ontap = $derived(editing.on ? (midi: number, string?: number) => editing.setPitch(midi, string) : undefined);
  const onkey = (event: KeyboardEvent) => onKey(event, practice, player, editing, along);
</script>

<svelte:window onkeydown={onkey} onkeyup={onkey} />

{#snippet toCheck()}
  {const text = $derived(doubts.length === 1 ? t("1 place to check") : t("{count} places to check", {count: doubts.length}))}
  {#if doubt}<button class="right" title={t("I have compared this place with the paper")} onclick={() => confirm(doubt)}>{t("This is right")}</button>{/if}
  <button class="doubts" aria-label={text} title={text} onclick={() => { const next = nextDoubt(doubts, doubt, practice.step); if (next) goToDoubt(next); }}>
    <b aria-hidden="true">!</b><span>{text}</span><span class="count">{doubts.length}</span></button>
{/snippet}

<main style:--white-keys={whiteKeys} style:--columns={neck && columnsOf(neck.frets)} class={[neck && "with-neck", editing.on && "correcting", doubts.length > 0 && narrow.current && "covered"]}>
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
    {#if doubts.length && !narrow.current}{@render toCheck()}{/if}
    {#if unchecked.has(page)}
      <button class="check" aria-label={t("Mark page as checked")} title={t("Mark page as checked")} onclick={() => check(page)}><Icon name="tick" /><span>{t("Mark page as checked")}</span></button>
    {/if}
    <button class="pencil" data-tour="correct" aria-label={t("Correct notes")} aria-pressed={editing.on} title={t("Correct notes (E)")} onclick={() => editing.on = !editing.on}><Icon name="pencil" /></button>
    <Help topics={tour.topics} {startTour} />
    <SettingsMenu {settings} />
  </header>
  <Sheet {practice} {player} ongoto={goTo} onpicture={() => player.load()} marked={editing.on ? editing.emptyBar : null} {doubts} ondoubt={goToDoubt} {style} {gap} />
  <div class="notes">
    {#if doubts.length && narrow.current}<div class="to-check">{@render toCheck()}</div>{/if}
    {#if rows.length}<NoteRows {rows} step={practice.step} {style} instrument={practice.instrument} lines={practice.lines} onneck={line => practice.played = line}
      played={along.played} listening={along.on} fifths={practice.step && practice.keyAt(practice.step.bar)}
      picked={editing.note} onpick={editing.on ? note => editing.pick(note) : undefined} />{/if}
    {#if practice.instrumentShown}
      {#if neck}<Neck {...neck} step={practice.step} {style} {ontap} />{:else}<Keyboard {notes} step={practice.step} {style} {ontap} played={along.played} />{/if}
    {/if}
  </div>
  {#if editing.on}<EditBar {practice} {player} {editing} {style} page={{id: page, number}} ondone={endCorrecting} />{:else}<Controls {practice} {player} {along} {midi} {settings} {style} />{/if}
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
  .pencil { flex: none; display: inline-flex; align-items: center; justify-content: center; width: 48px; padding: 0; }
  .pencil[aria-pressed="true"] { border-color: var(--text); background: var(--text); color: #fff; }
  .back, .check { flex: none; display: inline-flex; align-items: center; min-height: 44px; border-radius: 10px; }
  .back { gap: 2px; margin-left: -8px; padding: 0 10px 0 4px; color: var(--text); text-decoration: none; }
  .back:hover { background: var(--panel); }
  .check { gap: 6px; }
  .unchecked { flex: none; margin-left: auto; color: var(--warning); }
  .right, .doubts { flex: none; display: inline-flex; align-items: center; justify-content: center; gap: 6px; min-height: 44px; }
  .doubts b { width: 24px; border-radius: 12px; background: var(--warning); color: #fff; line-height: 24px; text-align: center; }
  .count { display: none; }
  .notes { position: relative; }
  .to-check { position: absolute; z-index: 1; right: 8px; bottom: calc(100% + 4px); display: flex; gap: 6px; }
  .covered { --covered: 52px; }  /* so that the end of the sheet can be scrolled above them */

  @media (width < 1100px) {
    .check { justify-content: center; width: 48px; padding: 0; }
    .check span { display: none; }
  }
  @media (680px <= width < 1100px) {
    .doubts span { display: none; }
    .doubts .count { display: inline; }
    header:has(.right) small { display: none; }  /* else little is left of the title */
  }
  @media (width < 390px) {
    .right + .doubts span { display: none; }  /* else there is no room for both */
    .right + .doubts .count { display: inline; }
  }
  @media (width < 680px), (height < 500px) {
    main { --side: 8px; --keyboard-height: clamp(72px, 30vh - 110px, 150px); grid-template-rows: auto minmax(25dvh, 1fr); }
    header { padding-block: 2px; }
    header > div { flex-direction: column; gap: 0; }
    h1 { max-width: 100%; font-size: 17px; }
    small { max-width: 100%; font-size: 13px; line-height: 1.3; }
    .back { justify-content: center; width: 44px; margin-left: -4px; padding: 0; }
    .back span { display: none; }
    .pencil { width: 44px; }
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
