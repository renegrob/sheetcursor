<!-- A piece without notes so far: what it is called, its pages, and why it can't be practised. -->
<script lang="ts">
  import {t} from "../text/i18n.svelte.ts";
  import type {Queue} from "../scanner/queue.svelte.ts";
  import type {Library} from "./library.svelte.ts";
  import PageState from "./PageState.svelte";
  import Reading from "./Reading.svelte";
  import Thumbnail from "./Thumbnail.svelte";
  import {isUnread, type PageRecord} from "./types.ts";

  const {library, queue, id, pages}: {library: Library; queue: Queue; id: string; pages: PageRecord[]} = $props();

  const title = $derived(library.pieces.find(piece => piece.id === id)?.title ?? "");
</script>

<main>
  <a href="#library">{t("Back to library")}</a>
  <h1>{title}</h1>
  {#if queue.running?.piece === id}
    <p>{t("As soon as one page is read, you can practise it here.")}</p>
  {:else}
    <p>{pages.every(isUnread) ? t("This piece has not been read yet, so there are no notes to practise.") : t("None of this piece's pages has notes yet.")}</p>
  {/if}
  <div class="reading"><Reading {library} {queue} piece={id} /></div>
  <ol>
    {#each pages as page, i (page.id)}
      <li>
        <div class="picture" role="img" aria-label={t("Page {page}", {page: i + 1})}><Thumbnail {library} page={page.id} /></div>
        <PageState {queue} {page} explained />
      </li>
    {/each}
  </ol>
</main>

<style>
  main { padding: 28px max(16px, 3%, 50% - 510px) 48px; }
  a { display: inline-flex; align-items: center; min-height: 44px; color: var(--right); }
  h1 { margin: 8px 0 12px; font-size: 28px; line-height: 1.2; overflow-wrap: anywhere; }
  p { max-width: 75ch; margin: 0 0 24px; }
  ol { display: grid; grid-template-columns: repeat(auto-fill, minmax(150px, 1fr)); gap: 18px; margin: 0; padding: 0; list-style: none; }
  .reading { margin: 0 0 24px; }
  .reading:empty { display: none; }
  li { display: grid; align-content: start; gap: 4px; }
  .picture { border: 1px solid var(--line); border-radius: 8px; overflow: hidden; }
  .picture > :global(*) { aspect-ratio: 210 / 297; }
</style>
