<!-- A piece in the library. It opens the piece, or is a tick box while pieces are selected. -->
<script lang="ts">
  import type {Format} from "../download/file.ts";
  import Menu from "../Menu.svelte";
  import Icon from "../practice/Icon.svelte";
  import {language, t} from "../text/i18n.svelte.ts";
  import type {Queue} from "../scanner/queue.svelte.ts";
  import type {Library} from "./library.svelte.ts";
  import Thumbnail from "./Thumbnail.svelte";
  import {hasNotes, isBackedUp, isUnread, type PieceRecord} from "./types.ts";

  interface Props {
    library: Library;
    queue: Queue;
    piece: PieceRecord;
    selected: boolean | null;  // null: nothing is being selected
    toggle: () => void;
    rename: () => void;
    pages: () => void;
    exportIt: () => void;
    download: (format: Format) => void;
    remove: () => void;
  }
  const {library, queue, piece, selected, toggle, rename, pages, exportIt, download, remove}: Props = $props();

  const id = $props.id();
  let menu = $state<Menu>();
  let checked = $state<boolean | null>(null);  // null: not known yet, or there is nothing to check
  let unread = $state(false);
  let readable = $state.raw({read: 0, of: 0});  // pages; those without staves don't count

  $effect(() => {
    let old = false;
    library.pagesOf(piece.id).then(all => {
      const read = all.filter(hasNotes);
      if (old) return;
      checked = read.length ? read.every(page => page.checked) : null;
      readable = {read: read.length, of: all.filter(page => hasNotes(page) || page.state !== "empty").length};
      unread = all.length > 0 && all.every(isUnread);
    }, () => {});  // the next change tells the problem
    return () => { old = true; };
  });

  const tags = $derived([...piece.tags].sort(new Intl.Collator(language()).compare));

  /** The menu gives the focus back to its button, and a window that opens then does so too. */
  function choose(action: () => void) {
    menu?.close();
    action();
  }
</script>

{#snippet about()}
  <span class="picture"><Thumbnail {library} page={piece.pages[0]} /></span>
  <b>{piece.title}</b>
  {#if piece.composer}<small>{piece.composer}</small>{/if}
  <small>
    {piece.pages.length === 1 ? t("1 page") : t("{n} pages", {n: piece.pages.length})}
    {#if checked !== null}· <span class={{unchecked: !checked}}>{checked ? t("Checked") : t("Not checked yet")}</span>{/if}
    {#if queue.running?.piece === piece.id}· <span>{t("Being read…")}</span>{:else if unread}· <span>{t("Not read yet")}</span>{/if}
  </small>
  {#if readable.read && readable.read < readable.of}<small>{t("Pages read: {read} of {all}", {read: readable.read, all: readable.of})}</small>{/if}
  {#if !isBackedUp(piece)}<small class="unchecked">{t("Not backed up")}</small>{/if}
  {#if tags.length}<small class="tags">{tags.join(" · ")}</small>{/if}
{/snippet}

{#snippet downloadAs(format: Format, text: string)}
  <button role="menuitem" tabindex="-1" onclick={() => choose(() => download(format))}>
    <span>
      {text}
      {#if readable.read < readable.of}<small class="part">{t("Pages read: {read} of {all}", {read: readable.read, all: readable.of})}</small>{/if}
    </span>
  </button>
{/snippet}

<li class={["piece", selected && "selected"]} data-piece={piece.id}>
  {#if selected === null}
    <a class="open" href="#piece/{encodeURIComponent(piece.id)}">{@render about()}</a>
    <button class="more" popovertarget={id} aria-haspopup="menu" aria-label={t("More for {name}", {name: piece.title})}
      title={t("More for {name}", {name: piece.title})}>⋯</button>
    <Menu {id} bind:this={menu} label={t("More for {name}", {name: piece.title})}>
      <button role="menuitem" tabindex="-1" onclick={() => choose(rename)}>{t("Rename and tag")}</button>
      <button role="menuitem" tabindex="-1" onclick={() => choose(pages)}>{t("Pages")}</button>
      <button role="menuitem" tabindex="-1" onclick={() => choose(exportIt)}>{t("Export")}</button>
      {#if readable.read}
        {@render downloadAs("musicxml", t("Download as MusicXML"))}
        {@render downloadAs("midi", t("Download as MIDI"))}
      {/if}
      <button role="menuitem" tabindex="-1" class="danger" onclick={() => choose(remove)}>{t("Delete")}</button>
    </Menu>
  {:else}
    <button class="open" role="checkbox" aria-checked={selected} onclick={toggle}>{@render about()}</button>
    <span class="tick">{#if selected}<Icon name="tick" />{/if}</span>
  {/if}
</li>

<style>
  .piece { position: relative; border: 1px solid var(--line); border-radius: 12px; background: var(--surface); }
  .piece:hover { border-color: var(--text); }
  .selected { border-color: var(--text); box-shadow: 0 0 0 2px var(--text); }
  .open {
    display: grid;
    align-content: start;
    gap: 2px;
    width: 100%;
    height: 100%;
    padding: 0 0 14px;
    border: 0;
    border-radius: 11px;
    background: none;
    color: inherit;
    text-align: left;
    text-decoration: none;
  }
  .open > * { margin: 0 14px; }
  .picture { height: 190px; margin: 0 0 8px; border-bottom: 1px solid var(--line); border-radius: 11px 11px 0 0; overflow: hidden; }
  .picture > :global(*) { height: 100%; }
  b { padding-right: 34px; overflow-wrap: anywhere; }
  small { color: var(--quiet); font-size: 14px; overflow-wrap: anywhere; }
  small > span { display: inline-block; }
  .part { display: block; }
  .unchecked { color: var(--warning); }
  .tags { color: var(--right); }
  .more { position: absolute; top: 191px; right: 4px; width: 44px; padding: 0; border-color: transparent; background: none; font-size: 22px; line-height: 1; }
  .more:hover { background: var(--panel); }
  .danger { color: var(--warning); }
  .tick {
    position: absolute;
    top: 10px;
    left: 10px;
    display: grid;
    place-items: center;
    width: 30px;
    height: 30px;
    border: 2px solid var(--text);
    border-radius: 8px;
    background: var(--surface);
    pointer-events: none;
  }
  .tick > :global(svg) { width: 20px; height: 20px; stroke-width: 3; }
</style>
