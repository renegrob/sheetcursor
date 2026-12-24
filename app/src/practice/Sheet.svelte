<!-- The pages of the piece with a band where you are, also scrolled by hand; on a phone the current line stands at the top. A tap goes to that place. -->
<script lang="ts">
  import {untrack} from "svelte";
  import type {Player} from "../player/player.svelte.ts";
  import type {Layout} from "../score/types.ts";
  import {t} from "../text/i18n.svelte.ts";
  import {phone} from "./phone.ts";
  import type {Practice} from "./practice.svelte.ts";

  interface Props {
    practice: Practice;
    player: Player;
    ongoto: (page: number, x: number, y: number) => void;
    onpicture: () => void;  // a page's picture has loaded or failed; on a slow connection all else waits for the first
  }
  const {practice, player, ongoto, onpicture}: Props = $props();

  const ABOVE = 30, BELOW = 20;  // pixels kept free around the current line
  const AROUND = 0.03;  // of the page: the most a phone shows above and below its lines
  const SCROLL_BAR = 16;  // pixels, its usual width
  const PATIENCE = 5000;  // milliseconds after scrolling by hand until the sheet follows the music again
  const calm = () => matchMedia("(prefers-reduced-motion: reduce)").matches;
  let scroller: HTMLElement;
  let width = $state(0), height = $state(0);  // of the scroller
  const pages: HTMLElement[] = $state([]);
  const failed: boolean[] = $state([]);  // the pages without their picture

  const step = $derived(practice.step), line = $derived(practice.line);
  const place = $derived(step && `${step.bar} ${step.pass} ${step.from}`);  // stays the same when the steps are worked out anew

  /** Where a line starts with half the space to the one before. */
  function startOf({systems}: Layout, top: number) {
    const above = Math.max(0, ...systems.filter(other => other.top < top).map(other => other.bottom));
    return top - Math.min(Math.max(top - above, 0) / 2, AROUND);
  }
  /** What is shown of a page: on a phone not its margins. */
  function partOf(layout: Layout) {
    const first = layout.systems[0], last = layout.systems.at(-1);
    return phone.current && first && last ? {from: startOf(layout, first.top), to: Math.min(last.bottom + AROUND, 1)} : {from: 0, to: 1};
  }

  // While the user looks elsewhere, the sheet stays there.
  let byHand = false, scrolledAt = 0;
  let held = false;  // a finger is on it
  function moved() {
    if (!byHand) scroller.scrollTo({top: scroller.scrollTop, behavior: "instant"});  // else the app's own smooth scroll would go on against it
    byHand = true;
    scrolledAt = performance.now();
  }
  function ontouch({touches}: TouchEvent) {
    held = [...touches].some(({target}) => scroller.contains(target as Node));
    moved();
  }
  /** Its scroll bar, also one that lies over the sheet; not the space beside the pages. */
  function onpointerdown({target, clientX}: PointerEvent) {
    if (target === scroller && clientX >= scroller.getBoundingClientRect().right - SCROLL_BAR) moved();
  }
  function onkeydown({key, target}: KeyboardEvent) {
    if (/^(ArrowUp|ArrowDown|Home|End)$/.test(key) && (target === scroller || target === document.body)) moved();
  }
  // These end it, once no finger is down: a turned phone, the start of the music, a step while it is stopped, and one while it plays after some time.
  $effect(() => {
    void width;
    byHand = false;
  });
  $effect(() => {
    if (player.playing) byHand = false;
  });
  $effect(() => {
    void [place, practice.moves];
    if (!untrack(() => player.playing) || performance.now() - scrolledAt >= PATIENCE) byHand = false;
  });

  $effect(() => {
    void [place, practice.moves, player.playing, width, height, phone.current];
    if (!byHand && !held) untrack(follow);
  });

  /** Scrolls to the current line: on a phone to have it at the top, else if it isn't fully visible. */
  function follow() {
    if (!line || !width || !height) return;
    const page = pages[line.page].getBoundingClientRect(), seenFrom = scroller.scrollTop;
    const start = page.top - scroller.getBoundingClientRect().top + seenFrom;
    const top = start + line.top * page.height, bottom = start + line.bottom * page.height;
    const spare = Math.max(height - (bottom - top), 0);
    if (!phone.current && top >= seenFrom && bottom <= seenFrom + height - Math.min(BELOW, spare / 2)) return;
    const seen = Math.min(bottom, seenFrom + height) - Math.max(top, seenFrom);
    if (!spare && seen > height / 2) return;  // too high to be seen as a whole, so the user chooses the part
    const above = phone.current ? Math.min((line.top - startOf(practice.piece.pages[line.page].layout, line.top)) * page.height, spare) : Math.min(ABOVE, spare / 2);
    scroller.scrollTo({top: top - above, behavior: calm() ? "auto" : "smooth"});
  }

  function goTo(event: MouseEvent, page: number) {
    const box = pages[page].getBoundingClientRect();
    ongoto(page, (event.clientX - box.left) / box.width, (event.clientY - box.top) / box.height);
    byHand = false;
    follow();  // also if this was the current place
  }
</script>

<svelte:window {onkeydown} />

<!-- Only what the user does counts as scrolling by hand, and then how the sheet moves on from that. -->
<!-- svelte-ignore a11y_no_static_element_interactions -->
<div class="scroller" bind:this={scroller} bind:clientWidth={width} bind:clientHeight={height}
  ontouchstart={ontouch} ontouchmove={moved} ontouchend={ontouch} ontouchcancel={ontouch} onwheel={moved}
  {onpointerdown} onscroll={() => { if (byHand) moved(); }}>
  {#each practice.piece.pages as {picture, layout}, i}
    {const {from, to} = $derived(partOf(layout))}
    <div class="view" style:aspect-ratio="{layout.width} / {layout.height * (to - from)}">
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

<style>
  .scroller { overflow: auto; overscroll-behavior: contain; padding: 14px; background: #e4e0d6; }
  .scroller:focus-visible { outline-offset: -3px; }  /* else it is cut off */
  .view { position: relative; max-width: 940px; margin: 0 auto; box-shadow: 0 2px 10px #0003; overflow: clip; }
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
    .view, .view + .view { max-width: none; margin: 0; }
    p { position: sticky; top: 0; }
  }
  @media (prefers-reduced-motion: reduce) {
    .band { transition: none; }
  }
</style>
