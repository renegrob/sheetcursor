<!-- The pages of the piece with a band where you are, also scrolled by hand; on a phone the current line stands at the top. A tap goes to that place. -->
<script lang="ts">
  import {tick, untrack, type Snippet} from "svelte";
  import type {Player} from "../player/player.svelte.ts";
  import {midi} from "../score/read.ts";
  import type {Layout} from "../score/types.ts";
  import {language, t} from "../text/i18n.svelte.ts";
  import {fullName, type NameStyle} from "../text/names.ts";
  import type {Doubt} from "../timeline/doubts.ts";
  import {phone} from "./phone.ts";
  import type {Gap, Page, Practice} from "./practice.svelte.ts";

  interface Props {
    practice: Practice;
    player: Player;
    ongoto: (page: number, x: number, y: number) => void;
    onpicture: () => void;  // a page's picture has loaded or failed; on a slow connection all else waits for the first
    marked?: number | null;  // the index of a bar that is marked, as it has no notes for the band
    doubts: Doubt[];
    ondoubt: (doubt: Doubt) => void;  // one was tapped
    style: NameStyle;
    gap?: Snippet<[Gap]>;
  }
  const {practice, player, ongoto, onpicture, marked = null, doubts, ondoubt, style, gap}: Props = $props();

  const ABOVE = 30, BELOW = 20;  // pixels kept free around the current line
  const AROUND = 0.03;  // of the page: the most a phone shows above and below its lines
  const SCROLL_BAR = 16;  // pixels, its usual width
  const MIDDLE = 60;  // C4: lower notes that are marked stand below their staff, others above it
  const PATIENCE = 5000;  // milliseconds after scrolling by hand until the sheet follows the music again
  const calm = () => matchMedia("(prefers-reduced-motion: reduce)").matches;
  let scroller: HTMLElement;
  let width = $state(0), height = $state(0);  // of the scroller
  // by the id of the page
  const sheets: Record<string, HTMLElement | null> = {};
  const failed: Record<string, boolean> = $state({});  // those without their picture

  const step = $derived(practice.step), line = $derived(practice.line);
  const place = $derived(step && Object.values(practice.spotOf(step)).join());  // stays the same when the steps are worked out anew, or pages join

  /** The pages, and what stands in for those that aren't ready. */
  const shown = $derived.by((): {id: string; page?: Page; gap?: Gap; index: number}[] => {
    const {pages, gaps = []} = practice.piece;
    const before = (index: number) => gaps.filter(gap => gap.before === index).map(gap => ({id: gap.id, gap, index}));
    return [...pages.flatMap((page, index) => [...before(index), {id: page.id, page, index}]), ...before(pages.length)];
  });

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

  // When pages join or are read again, what is on the screen stays where it is.
  let gliding = false;  // the app's own smooth scroll is under way
  $effect.pre(() => {
    void practice.piece;
    const kept = scroller && untrack(pageInView);
    if (!kept) return;
    const {id, at} = kept;
    void tick().then(() => {
      shift((sheets[id]?.getBoundingClientRect().top ?? at) - at);
      gaps.forEach((_, gap) => measure(gap));
    });
  });
  /** Moves the sheet by what it moved on the screen. */
  function shift(by: number) {
    if (Math.abs(by) < 0.5) return;
    const wasGliding = gliding;
    scroller.scrollTo({top: Math.round(scroller.scrollTop + by), behavior: "instant"});
    if (wasGliding && !byHand) follow();
  }

  // What stands in for a page can need more room when it says something else. It keeps that, so that it never gets lower.
  const gaps = new Map<HTMLElement, DOMRect>();
  function measure(gap: HTMLElement) {
    if (gaps.get(gap)?.width !== gap.getBoundingClientRect().width) gap.style.minHeight = "";
    const box = gap.getBoundingClientRect();
    gap.style.minHeight = `${box.height}px`;
    gaps.set(gap, box);
    return box;
  }
  const resized = new ResizeObserver(entries => {
    const kept = pageInView();
    let by = 0;
    for (const {target} of entries) {
      const before = gaps.get(target as HTMLElement), now = measure(target as HTMLElement);
      if (before?.width === now.width && kept && now.top < kept.at) by += now.height - before.height;  // else the window has changed
    }
    shift(by);
  });
  function watch(gap: HTMLElement) {
    measure(gap);
    resized.observe(gap);
    return () => {
      gaps.delete(gap);
      resized.unobserve(gap);
    };
  }
  /** The current page, or if it is out of view the first one there, and where its picture begins. */
  function pageInView(): {id: string; at: number} | undefined {
    const {pages} = practice.piece, {top, bottom} = scroller.getBoundingClientRect(), current = line && pages[line.page];
    return [...current ? [current] : [], ...pages].flatMap(({id}) => {
      const box = sheets[id]?.parentElement!.getBoundingClientRect();
      return box && box.bottom > top && box.top < bottom ? [{id, at: sheets[id]!.getBoundingClientRect().top}] : [];
    })[0];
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
    const page = sheets[practice.piece.pages[line.page].id]!.getBoundingClientRect(), seenFrom = scroller.scrollTop;
    const start = page.top - scroller.getBoundingClientRect().top + seenFrom;
    const top = start + line.top * page.height, bottom = start + line.bottom * page.height;
    const spare = Math.max(height - (bottom - top), 0);
    if (!phone.current && top >= seenFrom && bottom <= seenFrom + height - Math.min(BELOW, spare / 2)) return;
    const seen = Math.min(bottom, seenFrom + height) - Math.max(top, seenFrom);
    if (!spare && seen > height / 2) return;  // too high to be seen as a whole, so the user chooses the part
    const above = phone.current ? Math.min((line.top - startOf(practice.piece.pages[line.page].layout, line.top)) * page.height, spare) : Math.min(ABOVE, spare / 2);
    gliding = !calm();
    scroller.scrollTo({top: top - above, behavior: gliding ? "smooth" : "auto"});
  }

  /** Where a doubt is marked: a bar at its beginning, and a note left of it, at the edge of the line on its side. */
  function signOf({bar, note}: Doubt) {
    const {page, top, bottom, left} = practice.boxOf(bar), low = note && midi(note) < MIDDLE, number = practice.timeline.bars[bar].number;
    const text = note ? t("Bar {bar}: the note {note} may be wrong", {bar: number, note: fullName(note, style, language())}) : t("Bar {bar}: the lengths don't add up", {bar: number});
    return {page, x: note?.x ?? left, y: low ? bottom : top, low, text};
  }

  function goToDoubt(event: MouseEvent, doubt: Doubt) {
    event.stopPropagation();  // else the page goes to what is under the sign
    ondoubt(doubt);
    byHand = false;
    follow();
  }

  function goTo(event: MouseEvent, page: number) {
    const box = (event.currentTarget as Element).getBoundingClientRect();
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
  {onpointerdown} onscroll={() => { if (byHand) moved(); }} onscrollend={() => gliding = false}>
  {#each shown as {id, page, gap: missing, index} (id)}
    {#if page}
      {const {picture, layout} = $derived(page), number = $derived(page.number ?? index + 1)}
      {const {from, to} = $derived(partOf(layout))}
      <div class="view" style:aspect-ratio="{layout.width} / {layout.height * (to - from)}">
        <!-- svelte-ignore a11y_click_events_have_key_events, a11y_no_static_element_interactions (keys step instead) -->
        <div class="page" bind:this={sheets[id]} style:top="{-from / (to - from) * 100}%" style:aspect-ratio="{layout.width} / {layout.height}" onclick={event => goTo(event, index)}>
          {#if !failed[id]}
            <img src={picture} width={layout.width} height={layout.height} onload={onpicture} onerror={() => { failed[id] = true; onpicture(); }}
              alt={t("Page {page} of {title}", {page: number, title: practice.piece.title})}>
          {/if}
          {#each practice.loopPlaces.filter(place => place.page === index) as {top, bottom, left, right}}
            <div class="loop-bar" style:left="{left * 100}%" style:width="{(right - left) * 100}%"
              style:top="{top * 100}%" style:height="{(bottom - top) * 100}%"></div>
          {/each}
          {#each practice.changedSigns.filter(sign => sign.page === index) as {x, top, bottom, end, times}}
            <div class={["sign", end && "end", !times && "gone"]} style:left="{x * 100}%" style:top="{top * 100}%" style:height="{(bottom - top) * 100}%">{#if end && times}<b>{times}×</b>{/if}</div>
          {/each}
          {#each doubts as doubt (doubt.note ?? doubt.bar)}
            {const {page, x, y, low, text} = $derived(signOf(doubt))}
            {#if page === index}
              <button class={["doubt", doubt.note && "of-note", low && "low"]} tabindex="-1" aria-label={text} title={text} style:left="{x * 100}%" style:top="{y * 100}%"
                onclick={event => goToDoubt(event, doubt)}>!</button>
            {/if}
          {/each}
          {#if marked !== null && practice.boxOf(marked).page === index}
            {const {top, bottom, left, right} = $derived(practice.boxOf(marked))}
            <div class="marked" style:left="{left * 100}%" style:width="{(right - left) * 100}%" style:top="{top * 100}%" style:height="{(bottom - top) * 100}%"></div>
          {:else if step && line?.page === index}
            {#each practice.bands as {top, bottom}}
              <div class="band" data-tour="place" style:left="{step.x * 100}%" style:top="{top * 100}%" style:height="{(bottom - top) * 100}%"></div>
            {/each}
            {#each practice.linePlaces as {number, on, top, bottom} (number)}
              <span class={["row-number", on && "on"]} aria-hidden="true" style:top="{(top + bottom) * 50}%">{number}</span>
            {/each}
          {/if}
        </div>
        {#if failed[id]}<p role="alert">{t("Page {page} can't be shown: its picture could not be loaded.", {page: number})}</p>{/if}
      </div>
    {:else if missing}
      <div class="view gap" {@attach watch}>{@render gap?.(missing)}</div>
    {/if}
  {/each}
</div>

<style>
  .scroller { overflow: auto; overflow-anchor: none; overscroll-behavior: contain; padding: 14px 14px calc(14px + var(--covered, 0px)); background: #e4e0d6; }
  .scroller:focus-visible { outline-offset: -3px; }  /* else it is cut off */
  .view { position: relative; max-width: 940px; margin: 0 auto; box-shadow: 0 2px 10px #0003; overflow: clip; }
  .view + .view { margin-top: 14px; }
  .gap { min-height: 180px; background: var(--surface); }  /* room for most of what it can say, so that little moves */
  .page { position: absolute; width: 100%; background: var(--surface); cursor: pointer; }
  img { display: block; width: 100%; height: auto; }
  p { position: relative; margin: 0; padding: 16px 24px; pointer-events: none; }
  .loop-bar { position: absolute; background: #18181b14; pointer-events: none; }
  .marked { position: absolute; border: 3px solid var(--band); border-radius: 6px; pointer-events: none; }
  /* a repeat sign: a thick and a thin line with two dots, mirrored where a repeat starts; dashed where one was taken away */
  .sign { position: absolute; width: 12px; border-right: 4px solid var(--right); translate: -100%; pointer-events: none; }
  .sign::before { content: ""; position: absolute; inset: 0 3px 0 auto; border-right: 1.5px solid var(--right); }
  .sign::after { content: ":"; position: absolute; top: 50%; left: 0; translate: 0 -50%; color: var(--right); font-size: 18px; font-weight: 700; line-height: 1; }
  .sign:not(.end) { translate: 0; scale: -1 1; }
  .gone { border-right-style: dashed; }
  .gone::before, .gone::after { content: none; }
  .sign b { position: absolute; right: -4px; bottom: 100%; padding: 0 5px; border-radius: 6px; background: var(--right); color: #fff; font-size: 14px; }
  .doubt {
    position: absolute;
    z-index: 1;
    width: 24px;
    min-width: 0;
    height: 24px;
    min-height: 0;
    padding: 0;
    border: 0;
    border-radius: 12px;
    background: var(--warning);
    color: #fff;
    font-size: 16px;
    font-weight: 700;
    line-height: 24px;
  }
  .doubt::before { content: ""; position: absolute; inset: -8px; }  /* for a finger */
  .doubt.of-note { translate: calc(-100% - 8px); }
  .doubt.low { margin-top: -24px; }
  .row-number { position: absolute; left: 4px; padding: 0 6px; border: 1px solid var(--text); border-radius: 6px; translate: 0 -50%; background: var(--surface); color: var(--quiet); font-size: 13px; line-height: 20px; pointer-events: none; }
  .row-number:not(.on) { border-color: var(--line); }
  .row-number.on { background: var(--text); color: #fff; font-weight: 700; }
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
    .scroller { padding: 0 0 var(--covered, 0px); }
    .view, .view + .view { max-width: none; margin: 0; }
    .gap { border-block: 1px solid var(--line); box-shadow: none; }
    p { position: sticky; top: 0; }
  }
  @media (prefers-reduced-motion: reduce) {
    .band { transition: none; }
  }
</style>
