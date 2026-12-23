<!-- The pages of the piece with a band where you are. A tap goes to that place. -->
<script lang="ts">
  import {t} from "../text/i18n.svelte.ts";
  import type {Practice} from "./practice.svelte.ts";

  const {practice, ongoto}: {practice: Practice; ongoto: (page: number, x: number, y: number) => void} = $props();

  const ABOVE = 30, BELOW = 20;  // pixels kept free around the current line
  let scroller: HTMLElement;
  const pages: HTMLElement[] = $state([]);
  const failed: boolean[] = $state([]);  // the pages without their picture

  const step = $derived(practice.step), line = $derived(practice.line);

  // scrolls when the current line isn't fully visible
  $effect(() => {
    if (!step || !line) return;
    const page = pages[line.page].getBoundingClientRect();
    const start = page.top - scroller.getBoundingClientRect().top + scroller.scrollTop;
    const top = start + line.top * page.height, bottom = start + line.bottom * page.height;
    if (top >= scroller.scrollTop && bottom <= scroller.scrollTop + scroller.clientHeight - BELOW) return;
    const calm = matchMedia("(prefers-reduced-motion: reduce)").matches;
    scroller.scrollTo({top: top - ABOVE, behavior: calm ? "auto" : "smooth"});
  });

  function goTo(event: MouseEvent, page: number) {
    const box = pages[page].getBoundingClientRect();
    ongoto(page, (event.clientX - box.left) / box.width, (event.clientY - box.top) / box.height);
  }
</script>

<div class="scroller" bind:this={scroller}>
  {#each practice.piece.pages as {picture, layout}, i}
    <!-- svelte-ignore a11y_click_events_have_key_events, a11y_no_static_element_interactions (keys step instead) -->
    <div class="page" bind:this={pages[i]} style:aspect-ratio="{layout.width} / {layout.height}" onclick={event => goTo(event, i)}>
      {#if failed[i]}
        <p role="alert">{t("Page {page} can't be shown: its picture could not be loaded.", {page: i + 1})}</p>
      {:else}
        <img src={picture} width={layout.width} height={layout.height} onerror={() => failed[i] = true}
          alt={t("Page {page} of {title}", {page: i + 1, title: practice.piece.title})}>
      {/if}
      {#each practice.loopPlaces.filter(place => place.page === i) as {top, bottom, left, right}}
        <div class="loop-bar" style:left="{left * 100}%" style:width="{(right - left) * 100}%"
          style:top="{top * 100}%" style:height="{(bottom - top) * 100}%"></div>
      {/each}
      {#if step && line?.page === i}
        <div class="band" data-tour="place" style:left="{step.x * 100}%" style:top="{line.top * 100}%" style:height="{(line.bottom - line.top) * 100}%"></div>
      {/if}
    </div>
  {/each}
</div>

<style>
  .scroller { overflow: auto; padding: 14px; background: #e4e0d6; }
  .page {
    position: relative;
    max-width: 940px;
    margin: 0 auto;
    background: var(--surface);
    box-shadow: 0 2px 10px #0003;
    cursor: pointer;
  }
  .page + .page { margin-top: 14px; }
  img { display: block; width: 100%; height: auto; }
  p { margin: 0; padding: 24px; }
  .loop-bar { position: absolute; background: #18181b14; pointer-events: none; }
  .band {
    position: absolute;
    width: 3.6%;
    transform: translateX(-50%);
    border-radius: 6px;
    background: var(--band);
    mix-blend-mode: multiply;
    opacity: 0.75;
    pointer-events: none;
    transition: left 0.09s;
  }

  @media (max-width: 640px) {
    .scroller { padding: 6px; }
  }
  @media (prefers-reduced-motion: reduce) {
    .band { transition: none; }
  }
</style>
