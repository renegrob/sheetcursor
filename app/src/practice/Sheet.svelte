<!-- The pages of the piece with a band where you are; on a phone the current line and the next ones. A tap goes to that place. -->
<script lang="ts">
  import {t} from "../text/i18n.svelte.ts";
  import {linesFrom, type Shown} from "./lines.ts";
  import {phone} from "./phone.ts";
  import type {Practice} from "./practice.svelte.ts";

  interface Props {
    practice: Practice;
    ongoto: (page: number, x: number, y: number) => void;
    onpicture: () => void;  // a page's picture has loaded or failed; on a slow connection all else waits for the first
  }
  const {practice, ongoto, onpicture}: Props = $props();

  const ABOVE = 30, BELOW = 20;  // pixels kept free around the current line
  const calm = () => matchMedia("(prefers-reduced-motion: reduce)").matches;
  let scroller: HTMLElement, stack: HTMLElement;
  let width = $state(0), height = $state(0);  // of the scroller
  const pages: HTMLElement[] = $state([]);
  const failed: boolean[] = $state([]);  // the pages without their picture

  const step = $derived(practice.step), line = $derived(practice.line);

  // on a phone: the current line at the top, and the next ones that fit
  const shown = $derived(phone.current && line ? linesFrom(practice.piece.pages.map(page => page.layout), line, width, height) : null);
  const fits = $derived(!!shown && shown.height <= height);
  /** What is shown of a page, if anything. */
  const partOf = (page: number) => shown ? shown.parts.find(part => part.page === page) : {top: 0, bottom: 1};

  // when a line below becomes the current one, it moves up from where it stood
  let before: Shown | null = null;
  $effect(() => {
    const from = before?.lines.find(old => old.page === line?.page && old.top === line.top)?.y;
    before = shown;
    if (from && !calm()) stack.animate([{transform: `translateY(${from}px)`}, {transform: "none"}], {duration: 300, easing: "ease-out"});
  });

  // scrolls when the current line isn't fully visible, also after the size has changed
  $effect(() => {
    if (!step || !line || !width || !height || fits) return;
    const page = pages[line.page].getBoundingClientRect();
    const start = page.top - scroller.getBoundingClientRect().top + scroller.scrollTop;
    const top = start + line.top * page.height, bottom = start + line.bottom * page.height;
    const spare = Math.max(height - (bottom - top), 0) / 2;
    if (top >= scroller.scrollTop && bottom <= scroller.scrollTop + height - Math.min(BELOW, spare)) return;
    const seen = Math.min(bottom, scroller.scrollTop + height) - Math.max(top, scroller.scrollTop);
    if (!spare && seen > height / 2) return;  // too high to be seen as a whole, so the user chooses the part
    scroller.scrollTo({top: top - Math.min(ABOVE, spare), behavior: calm() ? "auto" : "smooth"});
  });

  function goTo(event: MouseEvent, page: number) {
    const box = pages[page].getBoundingClientRect();
    ongoto(page, (event.clientX - box.left) / box.width, (event.clientY - box.top) / box.height);
  }
</script>

<div class={["scroller", fits && "fits"]} bind:this={scroller} bind:clientWidth={width} bind:clientHeight={height}>
  <div bind:this={stack}>
    {#each practice.piece.pages as {picture, layout}, i}
      {const part = $derived(partOf(i))}
      {const {top: from, bottom: to} = $derived(part ?? {top: 0, bottom: 1})}
      <div class="view" hidden={!part} style:aspect-ratio="{layout.width} / {layout.height * (to - from)}">
        <!-- svelte-ignore a11y_click_events_have_key_events, a11y_no_static_element_interactions (keys step instead) -->
        <div class="page" bind:this={pages[i]} style:top="{-from / (to - from) * 100}%" style:aspect-ratio="{layout.width} / {layout.height}" onclick={event => goTo(event, i)}>
          {#if !failed[i]}
            <img src={picture} width={layout.width} height={layout.height} onload={onpicture} onerror={() => { failed[i] = true; onpicture(); }}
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
    .scroller { padding: 0; }
    .fits { overflow: hidden; }
    .view, .view + .view { max-width: none; margin: 0; }
  }
  @media (prefers-reduced-motion: reduce) {
    .band { transition: none; }
  }
</style>
