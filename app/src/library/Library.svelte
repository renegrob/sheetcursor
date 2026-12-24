<!-- The library: all pieces, what can be done with them, and the notes about data and copyright. -->
<script lang="ts">
  import {tick, untrack} from "svelte";
  import {SvelteSet} from "svelte/reactivity";
  import Waiting from "../add/Waiting.svelte";
  import {fileOf, save, type Format} from "../download/file.ts";
  import Help from "../help/Help.svelte";
  import {EXAMPLE_TOPICS} from "../help/topics.ts";
  import Welcome from "../help/Welcome.svelte";
  import SettingsMenu from "../settings/Settings.svelte";
  import type {Settings} from "../settings/settings.svelte.ts";
  import {language, t} from "../text/i18n.svelte.ts";
  import BackupHint from "./BackupHint.svelte";
  import BringBack from "./BringBack.svelte";
  import DeleteDialog from "./DeleteDialog.svelte";
  import ExportDialog from "./ExportDialog.svelte";
  import ImportDialog from "./ImportDialog.svelte";
  import type {Queue} from "../scanner/queue.svelte.ts";
  import type {Library} from "./library.svelte.ts";
  import Notices from "./Notices.svelte";
  import Pages from "./Pages.svelte";
  import PieceCard from "./PieceCard.svelte";
  import PieceDialog from "./PieceDialog.svelte";
  import Problem from "./Problem.svelte";
  import {reasonFor} from "./problem.ts";
  import Reading from "./Reading.svelte";
  import Storage from "./Storage.svelte";
  import {EXAMPLE, isBackedUp, type PageRecord, type PieceRecord} from "./types.ts";

  interface Props {
    library: Library;  // ready
    queue: Queue;
    settings: Settings;
    startTour: (topic?: string) => void;
    cameFrom: string;  // the piece that was open or added before, or ""
    add: (draft?: string) => Promise<void>;  // opens the window for adding sheet music, or goes on with a draft
  }
  const {library, queue, settings, startTour, cameFrom, add}: Props = $props();

  let main: HTMLElement, pieceDialog: PieceDialog, pagesDialog: Pages, question: DeleteDialog, exportDialog: ExportDialog, importDialog: ImportDialog;
  let filter = $state<string | null>(null), selecting = $state(false), deleting = $state.raw<PieceRecord[]>([]);
  let problem = $state.raw<unknown>(null), message = $state("");
  const picked = new SvelteSet<string>();

  const tags = $derived([...new Set(library.pieces.flatMap(piece => piece.tags))].sort(new Intl.Collator(language()).compare));
  const tag = $derived(filter !== null && tags.includes(filter) ? filter : null);
  const shown = $derived(library.pieces.filter(piece => tag === null || piece.tags.includes(tag)));
  const chosen = $derived(library.pieces.filter(piece => picked.has(piece.id)));

  // The example may have got other pages. The tour needs its own page first, and only that one can be brought back.
  const example = $derived(library.pieces.find(piece => piece.id === EXAMPLE));
  let exampleStart = $state.raw<PageRecord>();
  const known = $derived(exampleStart && exampleStart.id === example?.pages[0] ? exampleStart : undefined);
  const canTour = $derived(!!example && (!known || known.example !== undefined));  // until it is known, as usual
  const canComeBack = $derived(example?.pages.length === 1 && known?.example !== undefined && !known.scan);
  $effect(() => {
    if (!example) return;
    let old = false;
    library.pagesOf(EXAMPLE).then(([first]) => { if (!old) exampleStart = first; }, () => {});
    return () => { old = true; };
  });

  const focus = (selector: string) => main.querySelector<HTMLElement>(selector)?.focus();
  const inCard = (id: string, what: string) => `[data-piece="${CSS.escape(id)}"] ${what}`;
  $effect(() => {
    const id = cameFrom;
    untrack(() => {
      if (id && !shown.some(piece => piece.id === id)) filter = null;
    });
    if (id) void tick().then(() => focus(inCard(id, ".open")));
  });

  async function attempt(work: () => Promise<unknown>) {
    problem = null;
    message = "";
    try {
      await work();
    } catch (error) {
      console.error(error);
      problem = error;
    }
  }

  async function select(on: boolean) {
    selecting = on;
    picked.clear();
    await tick();
    focus(on ? ".all" : ".select");
  }
  function selectAll() {
    const all = shown.every(piece => picked.has(piece.id));
    picked.clear();
    if (!all) for (const {id} of shown) picked.add(id);
  }
  function toggle(id: string) {
    if (!picked.delete(id)) picked.add(id);
  }

  async function rename({id}: PieceRecord, title: string, tags: string[]) {
    await attempt(() => library.update(id, {title, tags}));
    await tick();
    focus(inCard(id, ".more"));  // the card may have moved
  }
  function addTags(more: string[]) {
    void attempt(() => library.addTags(chosen.map(piece => piece.id), more));
  }

  async function exported(pieces: PieceRecord[], done: string) {
    await attempt(() => library.markExported(pieces));
    if (!problem) message = done;
    await tick();
    if (document.activeElement === document.body) focus("h1");  // the suggestion with its button is gone
  }
  function imported(count: number) {
    problem = null;
    filter = null;
    message = count === 1 ? t("1 piece imported") : t("{n} pieces imported", {n: count});
  }
  $effect(() => {
    if (!message) return;
    const timer = setTimeout(() => message = "", Math.max(8000, message.length * 120));
    return () => clearTimeout(timer);
  });

  function download({id}: PieceRecord, format: Format) {
    void attempt(async () => save(await fileOf(library, settings, id, format)));
  }

  async function askDelete(pieces: PieceRecord[]) {
    deleting = pieces;
    await tick();
    question.open();
  }
  async function remove() {
    await attempt(() => library.remove(deleting.map(piece => piece.id)));
    await tick();
    if (document.activeElement === document.body) focus("h1");  // the button that was pressed is gone
  }
</script>

<main bind:this={main}>
  <header>
    <h1 tabindex="-1">SheetCursor</h1>
    <Help topics={EXAMPLE_TOPICS} {startTour} {library} {canTour} />
    <SettingsMenu {settings} />
    <div class="tools">
      {#if selecting}
        <b role="status">{t("{n} selected", {n: chosen.length})}</b>
        <button class="all" onclick={selectAll}>{t("Select all")}</button>
        <button class="main" disabled={!chosen.length} onclick={() => exportDialog.open(chosen)}>{t("Export")}</button>
        <button disabled={!chosen.length} onclick={() => pieceDialog.open(null)}>{t("Add tags")}</button>
        <button class="danger" disabled={!chosen.length} onclick={() => askDelete(chosen)}>{t("Delete")}</button>
        <button onclick={() => select(false)}>{t("Done")}</button>
      {:else}
        <button class="main" onclick={() => add()}>{t("Add sheet music")}</button>
        <button onclick={() => importDialog.open()}>{t("Import")}</button>
        {#if library.pieces.length}
          <button class="everything" onclick={() => exportDialog.open(library.pieces, true)}>{t("Export everything")}</button>
          <button class="select" onclick={() => select(true)}>{t("Select")}</button>
        {/if}
      {/if}
    </div>
  </header>

  {#if library.temporary}
    <p class="temporary">{t("This browser doesn't let the app store anything here. Pieces last only for this visit.")}</p>
  {/if}
  <Reading {library} {queue} />
  <Waiting {library} goOn={add} ongone={() => focus(".tools .main")} />
  {#if !settings.welcomed && canTour}<Welcome start={() => startTour()} close={() => settings.welcomed = true} />{/if}

  <BackupHint {library} {settings} exportPieces={pieces => exportDialog.open(pieces)} onclosed={() => focus("h1")} />

  {#if tags.length}
    <div class="tags" role="group" aria-label={t("Tags")}>
      <button class="tag" aria-pressed={tag === null} onclick={() => filter = null}>{t("All")}</button>
      {#each tags as name (name)}<button class="tag" aria-pressed={tag === name} onclick={() => filter = name}>{name}</button>{/each}
    </div>
  {/if}

  {#if library.pieces.length}
    <ul>
      {#each shown as piece (piece.id)}
        <PieceCard {library} {queue} {piece} selected={selecting ? picked.has(piece.id) : null} toggle={() => toggle(piece.id)}
          rename={() => pieceDialog.open(piece)} pages={() => pagesDialog.open(piece)}
          exportIt={() => exportDialog.open([piece])} download={format => download(piece, format)} remove={() => askDelete([piece])} />
      {/each}
    </ul>
  {:else}
    <div class="empty">
      <p>{t("No sheet music here yet. Add some, or import an export file.")}</p>
      <BringBack {library} />
    </div>
  {/if}

  {#if !library.temporary}<Storage {library} />{/if}
  <Notices temporary={library.temporary} />

  <PieceDialog bind:this={pieceDialog} known={tags} {rename} {addTags} />
  <Pages bind:this={pagesDialog} {library} {queue} />
  <ExportDialog bind:this={exportDialog} {library} onexported={exported} />
  <ImportDialog bind:this={importDialog} {library} onimported={imported} />
  <DeleteDialog bind:this={question} ondelete={remove}
    title={deleting.length === 1 ? t("Delete “{name}”?", {name: deleting[0].title}) : t("Delete {n} pieces?", {n: deleting.length})}>
    {#if deleting.length > 1}<ul class="names">{#each deleting as {id, title} (id)}<li>{title}</li>{/each}</ul>{/if}
    {#if deleting.some(piece => piece.id !== EXAMPLE || !canComeBack)}<p>{t("The pages are removed from this device. This can't be undone.")}</p>{/if}
    {#if deleting.some(piece => piece.id === EXAMPLE)}<p>{t("Help can bring the example back.")}</p>{/if}
    {#if !deleting.every(isBackedUp)}<p class="unsaved">{t("Not everything here is backed up. Export it first if you want to keep a copy.")}</p>{/if}
  </DeleteDialog>
  {#if problem}<Problem text={reasonFor(problem)} close={() => problem = null} />{/if}
  <div role="status">{#if message}<Problem good text={message} close={() => message = ""} />{/if}</div>
</main>

<style>
  main {
    --side: max(16px, 3%, 50% - 510px);
    --above: 28px;
    --menu-top: calc(var(--above) + 56px);  /* below the settings button */
    display: grid;
    grid-template-columns: minmax(0, 1fr);
    gap: 24px;
    padding: var(--above) var(--side) 48px;
  }
  header { display: flex; flex-wrap: wrap; align-items: center; gap: 12px; min-height: 48px; }
  h1 { flex: 1; margin: 0; font-size: 34px; line-height: 1.1; outline: none; }
  .tools { flex-basis: 100%; display: flex; flex-wrap: wrap; align-items: center; gap: 8px; }
  .temporary { margin: 0; padding: 12px 18px; border: 1px solid var(--warning); border-radius: 12px; color: var(--warning); }
  .tags { display: flex; flex-wrap: wrap; gap: 8px; }
  main > ul { display: grid; grid-template-columns: repeat(auto-fill, minmax(210px, 1fr)); gap: 18px; margin: 0; padding: 0; list-style: none; }
  .empty { display: grid; justify-items: start; gap: 12px; padding: 24px 0; }
  p { margin: 0; }
  .names { max-height: 30dvh; margin: 0 0 12px; padding-left: 20px; overflow: auto; }
  p + p { margin-top: 8px; }
  .unsaved { color: var(--warning); }

  @media (width < 800px) {
    .tools { gap: 6px; }  /* one line on a tablet, with and without a selection */
    .tools button { padding: 0 10px; }
  }
  @media (width < 680px), (height < 500px) {
    main { --above: 14px; gap: 18px; }
    h1 { font-size: 28px; }
  }
  @media (width < 500px) {
    main > ul { grid-template-columns: repeat(auto-fill, minmax(160px, 1fr)); gap: 12px; }
  }
</style>
