<!-- The card of the tour, the frame around the control it is about, and what ends the tour. -->
<script lang="ts">
  import {onMount, untrack} from "svelte";
  import {practiceKey} from "../practice/keys.ts";
  import {t} from "../text/i18n.svelte.ts";
  import {hasRoom, placeCard, type Box} from "./card.ts";
  import type {Topic} from "./topics.ts";
  import type {Ending, Tour} from "./tour.svelte.ts";

  const {tour, topic}: {tour: Tour; topic: Topic} = $props();

  const id = $props.id();
  let card: HTMLElement;
  let choosing = $state(false);
  let frame = $state.raw<Box | null>(null), place = $state.raw({left: 0, top: 0});

  const MARGIN = 7;  // of the frame's line to the edge of the screen, where the control fills it
  const drawn = $derived(frame && {left: Math.max(frame.left, MARGIN), right: Math.min(frame.right, innerWidth - MARGIN),
    top: Math.max(frame.top, MARGIN), bottom: Math.min(frame.bottom, innerHeight - MARGIN)});

  const controls = (name: string) => [...document.querySelectorAll(`[data-tour~="${name}"]`)];

  function around(elements: Element[]): Box | null {
    if (!elements.length) return null;
    const boxes = elements.map(element => element.getBoundingClientRect());
    return {
      left: Math.min(...boxes.map(box => box.left)), top: Math.min(...boxes.map(box => box.top)),
      right: Math.max(...boxes.map(box => box.right)), bottom: Math.max(...boxes.map(box => box.bottom)),
    };
  }

  /** The whole line of the sheet the band is on. */
  function currentLine(): Box | null {
    const [band] = controls("place"), box = around([band].filter(Boolean)), page = band?.parentElement?.getBoundingClientRect();
    return box && page ? {...box, left: page.left, right: page.right} : null;
  }

  // The app moves all the time: it scrolls, controls come and go. So look at every frame where things are.
  $effect(() => {
    const {target} = topic;
    let request: number, placed = false, seen = false;
    const look = () => {
      const marked = controls(target), size = card.getBoundingClientRect(), screen = {width: innerWidth, height: innerHeight};
      let box = around(marked);
      if (box && !hasRoom(size, screen, box)) box = around(marked.slice(0, 1));  // of names and keys only the names
      if (marked.length && !seen) {
        seen = true;
        if (target !== "place") marked[0].scrollIntoView({block: "nearest"});  // the sheet scrolls by itself
      }
      if (JSON.stringify(box) !== JSON.stringify(frame)) frame = box;
      const free = [box, around(controls("place")), currentLine(), around(controls("notes"))].filter(box => box !== null);
      const next = placeCard(size, screen, free, placed ? place : undefined);
      placed = true;
      if (next.left !== place.left || next.top !== place.top) place = next;
      request = requestAnimationFrame(look);
    };
    untrack(look);  // what it reads must not start this effect anew
    return () => cancelAnimationFrame(request);
  });

  $effect(() => {
    const [control] = tour.pressed ? controls(tour.pressed) : [];
    control?.setAttribute("data-pressed", "");
    return () => control?.removeAttribute("data-pressed");
  });

  onMount(() => {
    const before = document.activeElement;
    card.focus();
    return () => {
      clearTimeout(letGo);
      if (document.activeElement !== document.body) return;  // the user went to another control
      const back = before instanceof HTMLElement && before !== document.body && before.isConnected ? before : controls("help")[0];
      (back as HTMLElement | undefined)?.focus();
    };
  });

  function choose(id: string) {
    choosing = false;
    tour.start(id);
    card.focus();
  }

  const outside = (event: Event) => event.target instanceof Element && !card.contains(event.target) ? event.target : null;

  // Another control ends the tour before it does its own job. The controls move when the tour ends, so buttons wait for
  // the click, and the slider until it is let go. A list opens when it is pressed.
  let shownPlaying = false;  // what the play button showed when something was pressed
  let sliding = false, slid = false;  // slid: with a new value
  let letGo: ReturnType<typeof setTimeout>;

  /** A tempo set with the slider stays, however the tour ends. */
  const end = (ending: Ending = {}) => tour.stop({keep: sliding && slid ? "tempo" : undefined, ...ending});
  function endSliding() {
    if (sliding) end();
  }
  /** The lists of a loop would go with it, so it stays. */
  const endForList = (list: Element) => end(list.closest("[data-tour~='loop']") ? {keep: "loop"} : {});

  function onpointerdown(event: PointerEvent) {
    shownPlaying = tour.playing;
    const control = outside(event);
    if (control?.closest("select")) endForList(control);
    if (control?.closest("input")) {
      sliding = true;
      tour.hold();
    }
  }
  // A tap moves the slider only after the finger is up, so wait for that. Usually the change or click comes first.
  function onpointerup() {
    if (sliding) letGo = setTimeout(endSliding, 400);
  }
  function onclick(event: MouseEvent) {
    const button = outside(event)?.closest("button, a");
    // a click from the keyboard or from assistive technology has no detail, and no press before it
    if (button?.matches("[data-tour~='play']")) return playOrPause(event, event.detail ? shownPlaying : tour.playing);
    endSliding();
    if (button) tour.stop();
  }

  /** Does what the button showed, whatever played before the tour. */
  function playOrPause(event: Event, playing: boolean) {
    event.preventDefault();
    event.stopImmediatePropagation();  // else the button would act too
    end({play: !playing});
  }

  function onkey(event: KeyboardEvent) {
    if (event.ctrlKey || event.altKey || event.metaKey) return;
    if (!outside(event) && event.target !== card && event.key === " ") return event.stopImmediatePropagation();  // presses the card's button
    if (event.type === "keyup") return;
    if (event.key === "Escape") return end();
    const field = outside(event);
    if (field?.matches("input, select")) {
      if (event.key === "Tab" || event.key === "Shift") return;
      if (field.matches("select")) endForList(field);
      else end();
      return;
    }
    if (event.key === "ArrowRight" || event.key === "ArrowLeft") {
      event.preventDefault();
      event.stopImmediatePropagation();  // else it would step too
      if (event.repeat) return;
      if (event.key === "ArrowRight") tour.next();
      else tour.back();
    } else if (practiceKey(event)) {
      if (event.key === " ") playOrPause(event, tour.playing);
      else end();
    }
  }
</script>

<svelte:window onclickcapture={onclick} onpointerdowncapture={onpointerdown}
  onpointerupcapture={onpointerup} onpointercancelcapture={onpointerup} oninputcapture={() => slid = sliding} onchangecapture={endSliding}
  onkeydowncapture={onkey} onkeyupcapture={onkey} />

{#if drawn}
  <div class="frame" style:left="{drawn.left}px" style:top="{drawn.top}px"
    style:width="{drawn.right - drawn.left}px" style:height="{drawn.bottom - drawn.top}px"></div>
{/if}

<div class="card" bind:this={card} role="dialog" aria-labelledby="{id}-title" aria-describedby="{id}-text" tabindex="-1"
  style:left="{place.left}px" style:top="{place.top}px">
  <div aria-live="polite" aria-atomic="true">
    <small>{t("{number} of {count}", {number: tour.topics.indexOf(topic) + 1, count: tour.topics.length})}</small>
    <h2 id="{id}-title">{t(topic.title)}</h2>
    <p id="{id}-text">{t(topic.text)}</p>
  </div>
  <div class="buttons">
    <button aria-disabled={topic === tour.topics[0]} onclick={() => tour.back()}>{t("Back")}</button>
    <button class="next" onclick={() => tour.next()}>{t("Next")}</button>
    <button onclick={() => tour.replay()}>{t("Show again")}</button>
    <button aria-expanded={choosing} onclick={() => choosing = !choosing}>{t("Topics")}</button>
    <button class="end" onclick={() => tour.stop()}>{t("End tour")}</button>
  </div>
  {#if choosing}
    <ol>
      {#each tour.topics as other (other.id)}
        <li><button aria-current={other === topic ? "step" : undefined} onclick={() => choose(other.id)}>{t(other.title)}</button></li>
      {/each}
    </ol>
  {/if}
</div>

<style>
  .frame {
    position: fixed;
    z-index: 2;
    border-radius: 10px;
    outline: 3px solid var(--text);
    outline-offset: 3px;
    box-shadow: 0 0 0 10px color-mix(in srgb, var(--band) 65%, transparent);
    pointer-events: none;
  }
  .card {
    position: fixed;
    z-index: 3;
    width: min(360px, 100vw - 16px);
    max-height: calc(100dvh - 16px);
    overflow: auto;
    padding: 8px 16px 14px;
    border: 1px solid var(--text);
    border-radius: 14px;
    background: var(--surface);
    box-shadow: 0 6px 24px #0004;
  }
  small { display: block; color: var(--quiet); font-size: 14px; line-height: 44px; }
  h2 { margin: 0; font-size: 18px; line-height: 1.3; }
  p { margin: 4px 0 10px; font-size: 15px; }
  .buttons { display: flex; flex-wrap: wrap; gap: 6px; }
  .buttons button { flex: 1 0 auto; padding: 0 10px; font-size: 15px; }
  .buttons .end { position: absolute; top: 8px; right: 10px; }  /* beside the number */
  .next { border-color: var(--text); background: var(--text); color: #fff; }
  button[aria-disabled="true"] { color: var(--quiet); border-style: dashed; cursor: default; }
  ol { max-height: 30dvh; margin: 10px 0 0; padding: 0; overflow: auto; list-style: none; }
  li button { width: 100%; border-color: transparent; text-align: left; }
  li button[aria-current] { font-weight: 700; background: var(--panel); }

  :global([data-pressed]) { scale: 0.9; box-shadow: inset 0 0 0 60px color-mix(in srgb, var(--band) 60%, transparent); }
  @media (prefers-reduced-motion: no-preference) {
    :global([data-tour]) { transition: scale 0.12s; }
  }
  @media (width < 680px), (height < 500px) {
    .card { padding: 8px 12px 10px; }
    p { margin-bottom: 8px; }
  }
  @media (height < 600px) {  /* little room, so the number and the title share a line, and the buttons too */
    .card { width: min(560px, 100vw - 16px); }
    small, h2 { display: inline; font-size: 15px; line-height: 1.3; }
    small::after { content: " · "; }
    p { margin: 2px 0 6px; font-size: 14px; line-height: 1.3; }
    .buttons button { padding: 0 4px; font-size: 14px; }
    .buttons .end { position: static; }
  }
</style>
