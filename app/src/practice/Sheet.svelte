<!-- The pages of the piece with a band where you are; on a phone only the current line. A tap goes to that place. -->
<script lang="ts">
  import type {Layout} from "../score/types.ts";
  import {t} from "../text/i18n.svelte.ts";
  import {phone} from "./phone.ts";
  import type {Practice} from "./practice.svelte.ts";

  const {practice, ongoto}: {practice: Practice; ongoto: (page: number, x: number, y: number) => void} = $props();

  const ABOVE = 30, BELOW = 20;  // pixels kept free around the current line
  const AROUND = 0.03;  // of the page: shown above and below the line where it stands alone, if there is room
  let scroller: HTMLElement;
  let width = $state(0), height = $state(0);  // of the scroller
  const pages: HTMLElement[] = $state([]);
  const failed: boolean[] = $state([]);  // the pages without their picture

  const step = $derived(practice.step), line = $derived(practice.line);

  /** The part of a page that is shown, from top to bottom: the current line with half the space to its neighbours, or all. */
  function partOf({systems}: Layout) {
    if (!phone.current || !line) return {top: 0, bottom: 1};
    const {top, bottom} = line;
    const above = Math.max(0, ...systems.filter(other => other.top < top).map(other => other.bottom));
    const below = Math.min(1, ...systems.filter(other => other.top > top).map(other => other.top));
    return {top: top - Math.min(Math.max(top - above, 0) / 2, AROUND), bottom: bottom + Math.min(Math.max(below - bottom, 0) / 2, AROUND)};
  }

  // scrolls when the current line isn't fully visible, also after the size has changed
  $effect(() => {
    if (!step || !line || !width || !height) return;
    const page = pages[line.page].getBoundingClientRect();
    const start = page.top - scroller.getBoundingClientRect().top + scroller.scrollTop;
    const top = start + line.top * page.height, bottom = start + line.bottom * page.height;
    const spare = Math.max(height - (bottom - top), 0) / 2;
    if (top >= scroller.scrollTop && bottom <= scroller.scrollTop + height - Math.min(BELOW, spare)) return;
    const seen = Math.min(bottom, scroller.scrollTop + height) - Math.max(top, scroller.scrollTop);
    if (!spare && seen > height / 2) return;  // too high to be seen as a whole, so the user chooses the part
    const calm = matchMedia("(prefers-reduced-motion: reduce)").matches;
    scroller.scrollTo({top: top - Math.min(ABOVE, spare), behavior: calm ? "auto" : "smooth"});
  });

  function goTo(event: MouseEvent, page: number) {
    const box = pages[page].getBoundingClientRect();
    ongoto(page, (event.clientX - box.left) / box.width, (event.clientY - box.top) / box.height);
  }
</script>

<div class="scroller" bind:this={scroller} bind:clientWidth={width} bind:clientHeight={height}>
  {#each practice.piece.pages as {picture, layout}, i}
    {const {top: from, bottom: to} = $derived(partOf(layout))}
    <div class="view" hidden={phone.current && !!line && line.page !== i} style:aspect-ratio="{layout.width} / {layout.height * (to - from)}">
      <!-- svelte-ignore a11y_click_events_have_key_events, a11y_no_static_element_interactions (keys step instead) -->
      <div class="page" bind:this={pages[i]} style:top="{-from / (to - from) * 100}%" style:aspect-ratio="{layout.width} / {layout.height}" onclick={event => goTo(event, i)}>
        {#if !failed[i]}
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
      {#if failed[i]}<p role="alert">{t("Page {page} can't be shown: its picture could not be loaded.", {page: i + 1})}</p>{/if}
    </div>
  {/each}
</div>

<style>
  .scroller { overflow: auto; padding: 14px; background: #e4e0d6; }
  .scroller:focus-visible { outline-offset: -3px; }  /* else it is cut off */
  .view { position: relative; max-width: 940px; margin: 0 auto; box-shadow: 0 2px 10px #0003; overflow: hidden; }
  .view + .view { margin-top: 14px; }
  .page { position: absolute; width: 100%; background: var(--surface); cursor: pointer; }
  img { display: block; width: 100%; height: auto; }
  p { position: relative; margin: 0; padding: 16px 24px; pointer-events: none; }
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

  @media (width < 680px), (height < 500px) {
    .scroller { display: flex; flex-direction: column; padding: 0; }
    .scroller::before { content: ""; flex: 2; }  /* of the free space more above the line, so that it is close to the names */
    .scroller::after { content: ""; flex: 1; }
    .view { flex: none; width: 100%; max-width: none; margin: 0; }
    .view[hidden] { display: none; }
  }
  @media (prefers-reduced-motion: reduce) {
    .band { transition: none; }
  }
</style>
