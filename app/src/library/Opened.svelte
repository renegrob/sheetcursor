<!-- Opens a piece of the library in the practice screen, or says why that can't be done. Leaving releases its pictures. -->
<script lang="ts">
  import {onDestroy, untrack} from "svelte";
  import {busy} from "../busy.ts";
  import type {Corrected} from "../practice/editing.svelte.ts";
  import Practice from "../practice/Practice.svelte";
  import {Practice as PracticeState, type Piece} from "../practice/practice.svelte.ts";
  import {ScoreError} from "../score/types.ts";
  import {doubts} from "../scanner/quality.ts";
  import type {Queue} from "../scanner/queue.svelte.ts";
  import type {Settings} from "../settings/settings.svelte.ts";
  import {t} from "../text/i18n.svelte.ts";
  import Gap from "./Gap.svelte";
  import type {Library} from "./library.svelte.ts";
  import {readTabs} from "./tab.ts";
  import {closePiece, openPiece, readingOf, withEdits} from "./open.ts";
  import Problem from "./Problem.svelte";
  import {reasonFor} from "./problem.ts";
  import {StorageError, type PageRecord} from "./types.ts";
  import Unread from "./Unread.svelte";

  interface Props {
    library: Library;  // ready
    queue: Queue;
    id: string;
    settings: Settings;
    topic: string | null;  // of the tour to start with
    onunknown: () => void;
  }
  const {library, queue, id, settings, topic, onunknown}: Props = $props();

  let practice = $state.raw<PracticeState | null>(null), missing = $state.raw<PageRecord[]>([]), gone = $state(false);
  let failure = $state.raw<unknown>(null), problem = $state("");  // of opening, and of a change later
  let unchecked = $state.raw<ReadonlySet<string>>(new Set()), doubtful = $state.raw<ReadonlySet<string>>(new Set());
  const doubted = new Map<string, boolean>();  // by page and when it was read, so that each reading is judged once
  let piece: Piece | undefined, left = false;

  onDestroy(() => {
    left = true;
    if (piece) closePiece(piece);
  });

  let last: Promise<void> = Promise.resolve();
  $effect(() => {
    void library.pieces;  // new after every change, also when a page was read
    untrack(() => { last = last.then(look).then(() => void readTabs(library, id).catch(console.error)); });  // the piece can be used meanwhile
  });

  /** Opens the piece, or takes over what has changed since. One that is gone meanwhile stays as it is. */
  async function look() {
    if (left || saving) return;  // what is stored is behind what is shown; it looks again afterwards
    if (!practice && !missing.length && !library.pieces.some(piece => piece.id === id)) return onunknown();
    try {
      const before = piece, opened = await openPiece(library, id, before);
      if (piece !== before) return closeNew(opened.piece, piece!);  // corrected meanwhile
      piece = opened.piece;
      if (left) return closePiece(piece);
      ({missing} = opened);
      unchecked = new Set(opened.records.filter(page => !page.checked).map(page => page.id));
      doubtful = new Set(opened.records.filter(isDoubtful).map(page => page.id));
      if (practice && piece.pages.length) join(practice, piece);
      else if (piece.pages.length) practice = new PracticeState(piece, settings);
      else if (!missing.length) gone = true;  // every stored piece has pages
      failure = null;
    } catch (error) {
      if (!(error instanceof ScoreError)) console.error(error);
      failure = error;
    }
  }

  /** Releases the pictures that only this piece has. */
  function closeNew(opened: Piece, {pages}: Piece) {
    closePiece({...opened, pages: opened.pages.filter(({picture}) => !pages.some(page => page.picture === picture))});
  }

  const waiting = new Map<string, Parameters<Library["saveEdits"]>[0][number]>();  // corrections that aren't stored yet, by page
  let saving = false;

  /** Corrected pages are shown at once and stored afterwards, together with what else was corrected by then. */
  function correct(changes: Corrected) {
    const pages = practice!.piece.pages.map(page => {
      const change = changes.find(({id}) => id === page.id);
      if (!change) return page;
      const before = waiting.get(page.id)?.before ?? page.edits ?? [];
      waiting.set(page.id, {page: page.id, read: readingOf(page), before, after: change.edits});
      return withEdits(page, change.edits);
    });
    piece = {...practice!.piece, pages};
    practice!.setPages(pages, piece.gaps);
    void save();
  }

  async function save() {
    if (saving) return;
    saving = true;
    problem = "";
    const saved = busy();
    try {
      while (waiting.size) {
        const changes = [...waiting.values()];
        waiting.clear();
        if (await library.saveEdits(changes)) continue;
        problem = t("This page was changed in another tab.");
        break;
      }
    } catch (error) {
      console.error(error);
      problem = reasonFor(error);
    }
    waiting.clear();  // what was corrected after it builds on what isn't stored
    saving = false;
    saved();
    last = last.then(look);
  }

  function join(practice: PracticeState, {pages, gaps = []}: Piece) {
    const old = practice.piece, same = pages.length === old.pages.length && pages.every((page, i) => page === old.pages[i]);
    if (!same || JSON.stringify(gaps) !== JSON.stringify(old.gaps)) practice.setPages(pages, gaps);
  }

  function isDoubtful({id, scan}: PageRecord): boolean {
    if (!scan) return false;
    const key = `${id} ${scan.at}`;
    if (!doubted.has(key)) doubted.set(key, doubts(scan.raw) !== null);
    return doubted.get(key)!;
  }

  async function check(page: string) {
    problem = "";
    try {
      await library.check(page, true);
    } catch (error) {
      console.error(error);
      problem = reasonFor(error);
    }
  }

  const deleted = $derived(!library.pieces.some(piece => piece.id === id));
  const reason = $derived.by(() => {
    if (gone || deleted) return t("it was deleted");
    if (failure instanceof ScoreError) return t(failure.text, failure.values);
    if (!(failure instanceof StorageError)) return t("its files are damaged");
    if (failure.kind === "blocked") return t("a newer version of SheetCursor is open in another tab, so reload this page");
    return t("it could not be read from this browser's storage");
  });
</script>

{#if practice}
  <Practice {practice} {settings} {unchecked} {doubtful} {check} {correct} {topic}>
    {#snippet gap({id, number})}
      {const page = $derived(missing.find(page => page.id === id))}
      {#if deleted}<p class="deleted">{t("This piece was deleted.")}</p>
      {:else if page}<Gap {queue} {page} {number} />{/if}
    {/snippet}
  </Practice>
{:else if missing.length && !deleted}
  <Unread {library} {queue} {id} pages={missing} />
{:else if failure || gone || missing.length}
  <main>
    <p role="alert">{t("This piece can't be shown: {reason}", {reason})}</p>
    <a href="#library">{t("Back to library")}</a>
  </main>
{/if}
{#if problem}<Problem text={problem} close={() => problem = ""} />{/if}

<style>
  main { padding: 24px; }
  p { margin: 0 0 16px; }
  .deleted { margin: 0; padding: 78px 16px; text-align: center; }
  a { color: var(--right); }
</style>
