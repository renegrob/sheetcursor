<!-- The pages of a piece: their order, which are checked, and moving them between pieces. -->
<script lang="ts">
  import {tick} from "svelte";
  import {SvelteSet} from "svelte/reactivity";
  import Dialog from "../Dialog.svelte";
  import {Dragging, moveBehind} from "../dragging.svelte.ts";
  import {refocus} from "../focus.ts";
  import {t} from "../text/i18n.svelte.ts";
  import DeleteDialog from "./DeleteDialog.svelte";
  import {doubts} from "../scanner/quality.ts";
  import type {Queue} from "../scanner/queue.svelte.ts";
  import type {Library} from "./library.svelte.ts";
  import PageActions from "./PageActions.svelte";
  import PageState from "./PageState.svelte";
  import Problem from "./Problem.svelte";
  import {reasonFor} from "./problem.ts";
  import Thumbnail from "./Thumbnail.svelte";
  import {hasNotes, type PageRecord, type PieceRecord} from "./types.ts";

  const {library, queue}: {library: Library; queue: Queue} = $props();

  let dialog: Dialog, question: DeleteDialog, rereading: DeleteDialog, list = $state<HTMLElement>();
  let id = $state("");
  const piece = $derived(library.pieces.find(piece => piece.id === id));
  let records = $state.raw(new Map<string, PageRecord>());
  const doubted = $derived(new Set([...records.values()].filter(({scan}) => scan && doubts(scan.raw)).map(page => page.id)));
  const dragging = new Dragging(() => list);
  const pages = $derived(dragging.order ?? piece?.pages ?? []);
  const selected = new SvelteSet<string>();
  const chosen = $derived(pages.filter(page => selected.has(page)));
  let name = $state(""), source = $state(""), deleting = $state(""), again = $state("");
  const others = $derived(library.pieces.filter(other => other.id !== id));
  let problem = $state.raw<unknown>(null);

  export async function open(of: PieceRecord) {
    id = of.id;
    name = `${of.title} 2`;
    source = "";
    problem = null;
    selected.clear();
    await tick();
    dialog.open();
  }

  $effect(() => {
    if (!piece) return dialog.close();  // also when another tab deleted it
    let old = false;
    library.pagesOf(piece.id).then(all => { if (!old) records = new Map(all.map(page => [page.id, page])); }, () => {});
    return () => { old = true; };
  });

  $effect(() => {
    if (piece && !piece.pages.includes(deleting)) question.close();  // deleted meanwhile, maybe by another tab
    if (piece && !piece.pages.includes(again)) rereading.close();
  });

  let last: Promise<unknown> = Promise.resolve();

  /**
   * One change after the other. Each starts from the piece as it is at that moment: arrange() deletes what is left out,
   * and another tab may have added pages. What the user chose must be read before, as it can change while this waits.
   */
  function change(work: (piece: PieceRecord) => Promise<unknown>): Promise<unknown> {
    const target = id;
    return last = last.then(async () => {
      const now = library.pieces.find(piece => piece.id === target);
      if (!now) return;
      problem = null;
      try {
        await work(now);
      } catch (error) {
        console.error(error);
        problem = error;
      }
    });
  }

  async function move(page: string, by: 1 | -1) {
    await change(async ({id, pages}) => {
      const at = pages.indexOf(page), order = pages.toSpliced(at, 1);
      if (at >= 0 && at + by >= 0) await library.arrange(id, order.toSpliced(at + by, 0, page));
    });
    await tick();
    const [up, down] = list?.querySelectorAll<HTMLButtonElement>(`[data-page="${CSS.escape(page)}"] .move`) ?? [];
    const [first, second] = by < 0 ? [up, down] : [down, up];
    (first?.disabled ? second : first)?.focus();  // it was lost while the page moved
  }

  const drop = () => dragging.drop((page, before) => change(async ({id, pages}) => {
    const order = moveBehind(pages, page, before);
    if (order.join() !== pages.join()) await library.arrange(id, order);
  }));

  const mark = (page: string, checked: boolean) => change(() => library.check(page, checked));

  function readAgain(page: string) {
    if (!records.get(page)?.edits) return void queue.retry(page);
    again = page;
    rereading.open();
  }
  function askDelete(page: string) {
    deleting = page;
    question.open();
  }
  async function remove() {
    const gone = deleting, row = pages.indexOf(gone) + 1;
    await change(({id, pages}) => library.arrange(id, pages.filter(page => page !== gone)));
    await refocus(list?.parentElement, `li:nth-child(${row}) .delete`, "li:last-child .delete", "li button");
  }

  async function split(event: SubmitEvent) {
    event.preventDefault();
    const moved = chosen, title = name.trim();
    await change(async piece => {
      await library.split(piece.id, moved, title || `${piece.title} 2`);
      for (const page of moved) selected.delete(page);
    });
    await refocus(list?.parentElement, ".select input", "li button");
  }
  async function join(event: SubmitEvent) {
    event.preventDefault();
    const from = source;
    await change(async ({id}) => {
      await library.join(id, from);
      if (source === from) source = "";
    });
    await refocus(list?.parentElement, "select");
  }
</script>

<svelte:window onpointermove={event => dragging.move(event)} onpointerup={drop} onpointercancel={() => dragging.cancel()} />

<Dialog bind:this={dialog} onclose={() => dragging.cancel()} title={piece ? t("Pages of {title}", {title: piece.title}) : ""}>
  {#if piece}
    <ol bind:this={list}>
      {#each pages as page, i (page)}
        {const record = $derived(records.get(page))}
        <li class={{dragged: dragging.id === page}} data-page={page}>
          {#if pages.length > 1}
            <label class="select"><input type="checkbox" aria-label={t("Select page {page}", {page: i + 1})}
              bind:checked={() => selected.has(page), on => { if (on) selected.add(page); else selected.delete(page); }}></label>
          {/if}
          <span class="picture"><Thumbnail {library} {page} /></span>
          <div class="about">
            <b>{t("Page {page}", {page: i + 1})}</b>
            {#if record && hasNotes(record)}
              <small class={{unchecked: !record.checked}}>{record.checked ? t("Checked") : t("Not checked yet")}</small>
              {#if doubted.has(page)}<small class="unchecked">{t("Probably not read well. It may help to take the picture again and add it anew.")}</small>{/if}
              <span class="buttons">
                <button onclick={() => mark(page, !record.checked)}>
                  {record.checked ? t("Mark page as not checked") : t("Mark page as checked")}</button>
                {#if !record.example && record.state === "ready" && !queue.stateOf(page)}<button onclick={() => readAgain(page)}>{t("Read again")}</button>{/if}
                {#if record.previous}<button disabled={queue.stateOf(page) !== null} onclick={() => change(() => library.usePrevious(page))}>{t("Use the previous reading")}</button>{/if}
              </span>
            {/if}
            {#if record}<PageState {queue} page={record} />{/if}
          </div>
          {#if pages.length > 1}
            <PageActions page={i + 1} of={pages.length} removes={t("Delete page {page}", {page: i + 1})} move={by => move(page, by)}
              remove={() => askDelete(page)} grab={event => dragging.grab(event, page, pages)} />
          {/if}
        </li>
      {/each}
    </ol>

    {#if chosen.length && chosen.length < pages.length}
      <form onsubmit={split}>
        <label>{t("Name of the new piece")} <input bind:value={name} maxlength="120" autocomplete="off"></label>
        <button>{t("Make a new piece")}</button>
        <small>{t("The selected pages move there.")}</small>
      </form>
    {:else if pages.length > 1}
      <p>{t("To make a new piece from some of the pages, select them.")}</p>
    {/if}
    {#if others.length}
      <form onsubmit={join}>
        <label>{t("Add the pages of another piece")}
          <select bind:value={source}>
            <option value="">{t("Choose a piece")}</option>
            {#each others as {id, title} (id)}<option value={id}>{title}</option>{/each}
          </select>
        </label>
        <button disabled={!source}>{t("Add its pages")}</button>
        <small>{t("They move to the end of this piece, and the other piece is gone.")}</small>
      </form>
    {/if}
  {/if}

  <DeleteDialog bind:this={question} title={t("Delete page {page}?", {page: pages.indexOf(deleting) + 1})} ondelete={remove}>
    {t("The page is removed from this device. This can't be undone.")}
  </DeleteDialog>
  <DeleteDialog bind:this={rereading} title={t("Read page {page} again?", {page: pages.indexOf(again) + 1})} action={t("Read again")}
    ondelete={() => void queue.retry(again)}>
    {t("Your corrections stay with the reading before. You can go back to it.")}
    {#if records.get(again)?.previousEdits}{t("The older corrections, of the reading before that, are lost.")}{/if}
  </DeleteDialog>
  {#if problem}<Problem text={reasonFor(problem)} close={() => problem = null} />{/if}
</Dialog>

<style>
  ol { display: grid; gap: 8px; margin: 0; padding: 0; list-style: none; }
  li {
    display: flex;
    align-items: center;
    gap: 12px;
    padding: 8px;
    border: 1px solid var(--line);
    border-radius: 10px;
    background: var(--surface);
  }
  .dragged { border-color: var(--text); box-shadow: 0 0 0 2px var(--text), 0 6px 18px #0003; }
  .select { display: grid; place-items: center; width: 44px; height: 44px; margin: 0 -12px 0 -6px; cursor: pointer; }
  .select input { width: 22px; height: 22px; margin: 0; accent-color: var(--text); }
  .picture { flex: none; width: 64px; height: 84px; border: 1px solid var(--line); border-radius: 4px; overflow: hidden; }
  .picture > :global(*) { height: 100%; }
  .about { flex: 1; display: grid; justify-items: start; min-width: 0; }
  .buttons { display: flex; flex-wrap: wrap; gap: 6px; margin-top: 4px; }
  .buttons button { min-height: 44px; padding: 4px 10px; font-size: 14px; line-height: 1.2; text-align: left; }
  small { color: var(--quiet); font-size: 14px; }
  .unchecked { color: var(--warning); }
  p { margin: 14px 0 0; color: var(--quiet); font-size: 14px; }
  form { display: flex; flex-wrap: wrap; align-items: end; gap: 4px 10px; margin-top: 16px; padding-top: 14px; border-top: 1px solid var(--line); }
  form label { flex: 1 1 220px; min-width: 0; display: grid; gap: 4px; color: var(--quiet); font-size: 14px; }
  form :is(input, select) { width: 100%; color: var(--text); font-size: 16px; }
  form small { flex-basis: 100%; }

  @media (width < 560px) {
    li { display: grid; grid-template-columns: auto auto 1fr; gap: 4px 12px; }
  }
</style>
