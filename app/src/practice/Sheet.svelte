<!-- The pages of the piece with a band where you are. A tap goes to that place. -->
<script lang="ts">
  import {t} from "../text/i18n.svelte.ts";
  import type {Practice} from "./practice.svelte.ts";

  const {practice}: {practice: Practice} = $props();

  const ABOVE = 30, BELOW = 20;  // pixels kept free around the current line
  let scroller: HTMLElement;
  const pages: HTMLElement[] = $state([]);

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
    practice.goTo(page, (event.clientX - box.left) / box.width, (event.clientY - box.top) / box.height);
  }
</script>

<div class="scroller" bind:this={scroller}>
  {#each practice.piece.pages as {picture, layout}, i}
    <!-- svelte-ignore a11y_click_events_have_key_events, a11y_no_static_element_interactions (keys step instead) -->
    <div class="page" bind:this={pages[i]} onclick={event => goTo(event, i)}>
      <img src={picture} width={layout.width} height={layout.height}
        alt={t("Page {page} of {title}", {page: i + 1, title: practice.piece.title})}>
      {#if step && line?.page === i}
        <div class="band" style:left="{step.x * 100}%" style:top="{line.top * 100}%" style:height="{(line.bottom - line.top) * 100}%"></div>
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
