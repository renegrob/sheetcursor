<!-- The pages that are about to be added: how good their pictures are, and their order. -->
<script lang="ts">
  import {tick} from "svelte";
  import Dialog from "../Dialog.svelte";
  import {Dragging} from "../dragging.svelte.ts";
  import {refocus} from "../focus.ts";
  import DeleteDialog from "../library/DeleteDialog.svelte";
  import PageActions from "../library/PageActions.svelte";
  import Icon from "../practice/Icon.svelte";
  import {english} from "../text/english.ts";
  import {t} from "../text/i18n.svelte.ts";
  import {isPoor, type Adding, type NewPage} from "./adding.svelte.ts";
  import type {Verdict} from "./sharpness.ts";

  const {adding, replace}: {adding: Adding; replace: (page: NewPage) => void} = $props();

  const SAYS: Record<Verdict, string> = {
    good: english("Sharp"),
    small: english("Small picture: some notes may be misread"),
    unsure: english("A bit soft: some notes may be misread"),
    patchy: english("Blurred in places: better take it again"),
    blurred: english("Blurred: better take it again"),
    dark: english("Too dark or pale: better take it again"),
    empty: english("No sheet music seen here"),
  };

  let list = $state<HTMLElement>(), view: Dialog, question: DeleteDialog;
  const dragging = new Dragging(() => list);
  const pages = $derived.by(() => {
    const {order} = dragging;
    if (!order) return adding.pages;
    const place = (page: NewPage) => (order.indexOf(page.id) + order.length + 1) % (order.length + 1);  // new ones last
    return adding.pages.toSorted((a, b) => place(a) - place(b));
  });
  $effect(() => {
    if (dragging.order?.some(id => !adding.pages.some(page => page.id === id))) dragging.cancel();  // one is gone
  });

  let shown = $state(""), address = $state(""), removing = $state("");
  const numberOf = (id: string) => pages.findIndex(page => page.id === id) + 1;

  function look({id, picture}: NewPage) {
    shown = id;
    address = URL.createObjectURL(picture!.picture);
    view.open();
  }
  function endLook() {
    URL.revokeObjectURL(address);
    address = "";
  }
  /** The notes are in the middle, not in the corner. */
  function centre({currentTarget}: Event) {
    const image = currentTarget as HTMLElement, scroller = image.closest("dialog > div")!;
    scroller.scrollTo((scroller.scrollWidth - scroller.clientWidth) / 2, (scroller.scrollHeight - scroller.clientHeight) / 2);
  }

  async function move(id: string, by: 1 | -1) {
    adding.move(id, by);
    await tick();
    const [up, down] = list?.querySelectorAll<HTMLButtonElement>(`[data-page="${id}"] .move`) ?? [];
    const [first, second] = by < 0 ? [up, down] : [down, up];
    (first?.disabled ? second : first)?.focus();
  }

  let turning = $state(false);
  async function turn(id: string) {
    const row = numberOf(id);
    turning = true;
    await adding.turn(id).catch(console.warn);  // such as no memory: it stays as it is
    turning = false;
    void refocus(list?.closest("dialog"), `li:nth-child(${row}) .turn`);
  }

  function askRemove(page: NewPage) {
    if (!page.camera) return remove(page.id);  // the file is still there
    removing = page.id;
    question.open();
  }
  function remove(id: string) {
    const row = numberOf(id);
    adding.remove(id);
    void refocus(list?.closest("dialog"), `li:nth-child(${row}) .delete`, "li:last-child .delete", ".choose button");
  }
</script>

<svelte:window onpointermove={event => dragging.move(event)} onpointercancel={() => dragging.cancel()}
  onpointerup={() => dragging.drop((id, before) => adding.moveBehind(id, before))} />

<ol bind:this={list}>
  {#each pages as page, i (page.id)}
    {const {id, name, camera, picture, thumbnail, pdf} = $derived(page)}
    <li class={{dragged: dragging.id === id}} data-page={id}>
      {#if picture}
        <button class="picture" aria-label={t("Look at page {page} in full size", {page: i + 1})} title={t("Look at page {page} in full size", {page: i + 1})}
          onclick={() => look(page)}><img src={thumbnail} alt="" draggable="false"><span class="zoom"><Icon name="zoom" /></span></button>
      {:else}
        <span class="picture"></span>
      {/if}
      <div class="about">
        <b>{t("Page {page}", {page: i + 1})}</b>
        {#if !camera}<small class="name">{name}</small>{/if}
        {#if picture}
          {const says = $derived(SAYS[picture.verdict])}
          <span class={{poor: isPoor(page)}}>{t(says)}</span>
          <span class="actions">
            <button class="turn" disabled={turning} aria-label={t("Turn page {page} to the right", {page: i + 1})} onclick={() => turn(id)}>{t("Turn")}</button>
            <button class="replace" aria-label={t("Replace page {page}", {page: i + 1})} onclick={() => replace(page)}>{t("Replace")}</button>
          </span>
        {:else if pdf}
          <span>{pdf === true ? t("Opening the PDF…") : t("PDF: page {page} of {of}", {page: pdf.number, of: pdf.of})}</span>
        {:else}
          <span>{t("Checking…")}</span>
        {/if}
      </div>
      <PageActions page={i + 1} of={pages.length} removes={t("Remove page {page}", {page: i + 1})} move={by => move(id, by)}
        remove={() => askRemove(page)} grab={event => dragging.grab(event, id, pages.map(page => page.id))} />
    </li>
  {/each}
</ol>

<Dialog bind:this={view} wide title={t("Page {page}", {page: numberOf(shown)})} onclose={endLook}>
  {#if address}<img class="large" src={address} alt={t("Page {page}", {page: numberOf(shown)})} onload={centre}>{/if}
</Dialog>
<DeleteDialog bind:this={question} title={t("Remove page {page}?", {page: numberOf(removing)})} action={t("Remove")} ondelete={() => remove(removing)}>
  {t("You took this picture here, so there may be no other copy of it.")}
</DeleteDialog>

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
  .picture { flex: none; width: 72px; height: 96px; padding: 0; border: 1px solid var(--line); border-radius: 4px; background: var(--panel); overflow: hidden; }
  button.picture { position: relative; cursor: zoom-in; }
  .zoom { position: absolute; right: 0; bottom: 0; display: grid; padding: 3px; border-radius: 6px 0 0; background: var(--surface); }
  .zoom > :global(svg) { width: 18px; height: 18px; }
  .picture img { display: block; width: 100%; height: 100%; object-fit: cover; object-position: top; }
  .about { flex: 1; min-width: 0; display: grid; justify-items: start; line-height: 1.3; }
  .name { max-width: 100%; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; color: var(--quiet); font-size: 14px; }
  .about span { font-size: 15px; }
  .about .poor { color: var(--warning); font-weight: 700; }
  .actions { display: flex; flex-wrap: wrap; gap: 6px; margin-top: 6px; }
  .actions button { padding: 4px 12px; font-size: 14px; }
  .large { display: block; margin: 0 auto; }

  @media (width < 560px) {
    li { display: grid; grid-template-columns: auto minmax(0, 1fr); gap: 4px 12px; }
  }
</style>
