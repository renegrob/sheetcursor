<!-- The guitar's neck as in tablature: the nut on the left, the thin string on top. A dot with the name is where to press; the other places of a
     note are rings. The parent sets --neck-height and --keyboard-width.
     With `ontap` a tap on a place says what sounds there, and the frets are wide enough for a finger. -->
<script lang="ts">
  import SideScroll, {show} from "../practice/SideScroll.svelte";
  import type {Step} from "../timeline/steps.ts";
  import {language, t} from "../text/i18n.svelte.ts";
  import {fullName, noteName, type NameStyle} from "../text/names.ts";
  import {placesOf, STRINGS, type Place} from "./fingering.ts";
  import {sounding} from "./instruments.ts";
  import {columnsOf, type Frets} from "./neck.ts";

  interface Props {
    step: Step | undefined;
    places: Map<number, Place | null>;  // where to press each note, by its id
    lower: number;  // semitones that it sounds lower than written
    frets: Frets;
    style: NameStyle;
    ontap?: (midi: number, string: number) => void;
  }
  const {step, places, lower, frets, style, ontap}: Props = $props();

  const MARKS = [3, 5, 7, 9, 15, 17, 19, 21];
  const LINES = STRINGS.length + 1;  // the last is for the numbers
  const strings = STRINGS.map((_, string) => string).toReversed();

  const columns = $derived(columnsOf(frets));
  const numbers = $derived(Array.from({length: columns}, (_, i) => frets.from + i));
  const x = (fret: number) => `${(fret - frets.from + 0.5) / columns * 100}%`;
  const y = (line: number) => `${(line + 0.5) / LINES * 100}%`;
  const inSight = ({fret}: Place) => fret >= frets.from && fret <= frets.to;
  const key = ({string, fret}: Place) => `${string} ${fret}`;

  const notes = $derived((["struck", "held"] as const).flatMap(look => (step?.[look] ?? []).filter(note => !note.row.startsWith("V")).map(note => ({note, look}))));
  /** Each place once: a struck note before a held one, as they come. */
  const dots = $derived([...new Map(notes.toReversed().flatMap(({note, look}) => {
    const place = places.get(note.id);
    return place ? [[key(place), {note, look, place}] as const] : [];
  })).values()].toReversed());
  const rings = $derived.by(() => {
    const pressed = new Set(dots.map(({place}) => key(place)));
    return [...new Map(notes.flatMap(({note}) => placesOf(sounding(note, {lower}))).filter(place => inSight(place) && !pressed.has(key(place)))
      .map(place => [key(place), place])).values()];
  });

  let neck: HTMLElement, width = $state(0);
  // the first of the dots stays in sight
  $effect(() => {
    void [width, dots];
    const dot = ontap && neck.querySelector<HTMLElement>(".dot");
    if (dot) show(dot);
  });

  function tap({currentTarget, clientX, clientY}: MouseEvent) {
    const box = (currentTarget as Element).getBoundingClientRect(), string = strings[Math.floor((clientY - box.top) / box.height * LINES)];
    const fret = frets.from + Math.min(Math.max(Math.floor((clientX - box.left) / box.width * columns), 0), columns - 1);
    if (string !== undefined) ontap?.(STRINGS[string] + fret, string);
  }
</script>

<SideScroll on={!!ontap}>
<!-- svelte-ignore a11y_click_events_have_key_events, a11y_no_static_element_interactions (the correcting bar does the same) -->
<div class={["neck", ontap && "tapped"]} data-tour="notes" aria-hidden="true" bind:this={neck} bind:clientWidth={width} onclick={ontap && tap}
  style:--least="{columns * 44}px">
  {#each strings as string, line}<i class="string" style:top={y(line)} style:height="{1 + (STRINGS.length - 1 - string) * 0.4}px"></i>{/each}
  {#each numbers as fret (fret)}
    {#if fret}<i class="fret" style:left="{(fret - frets.from + 1) / columns * 100}%"></i><small style:left={x(fret)} style:top={y(LINES - 1)}>{fret}</small>{/if}
    {#if fret === 0}<i class="nut" style:left="{100 / columns}%"></i>{/if}
    {#if MARKS.includes(fret)}<i class="mark" style:left={x(fret)} style:top="{3 / LINES * 100}%"></i>{/if}
    {#if fret === 12}{#each [2, 4] as line}<i class="mark" style:left={x(fret)} style:top="{line / LINES * 100}%"></i>{/each}{/if}
  {/each}
  {#each rings as place (key(place))}
    <i class="ring" data-place={key(place)} style:left={x(place.fret)} style:top={y(strings.indexOf(place.string))}></i>
  {/each}
  {#each dots.filter(({place}) => inSight(place)) as {note, look, place} (key(place))}
    <span class={["dot", look]} data-row="R" data-place={key(place)} style:left={x(place.fret)} style:top={y(strings.indexOf(place.string))}>{note.muted ? "×" : noteName(note, style, language())}</span>
  {/each}
</div>
</SideScroll>
<ul class="only-heard">
  {#each dots as {note, place} (key(place))}
    {const values = $derived({note: note.muted ? t("X, muted") : fullName(note, style, language()), string: STRINGS.length - place.string, fret: place.fret})}
    <li>{place.fret && !note.muted ? t("{note}: string {string}, fret {fret}", values) : t("{note}: string {string}, open", values)}</li>
  {/each}
</ul>

<style>
  .neck {
    position: relative;
    height: var(--neck-height);
    width: min(100% - 2 * var(--side), var(--keyboard-width));
    margin: 0 auto;
    touch-action: manipulation;
  }
  .tapped { min-width: var(--least); cursor: pointer; }
  i, small, .dot { position: absolute; }
  .string { left: 0; right: 0; background: #8a8577; transform: translateY(-50%); }
  .fret, .nut { top: 3%; height: calc(6 / 7 * 100% - 6%); transform: translateX(-50%); }
  .fret { width: 1px; background: #b9b4a6; }
  .nut { width: 5px; background: var(--text); }
  .mark { width: 9px; height: 9px; border-radius: 50%; background: #d5d0c2; transform: translate(-50%, -50%); }
  small { color: var(--quiet); font-size: 12px; line-height: 1; transform: translate(-50%, -50%); }
  .ring { width: 13px; height: 13px; border: 2px solid #77736a; border-radius: 50%; background: var(--background); transform: translate(-50%, -50%); }
  .dot {
    display: flex;
    align-items: center;
    justify-content: center;
    min-width: calc(var(--neck-height) / 7 + 3px);
    height: calc(var(--neck-height) / 7 - 1px);
    padding: 0 4px;
    border: 2px solid var(--row);
    border-radius: 12px;
    background: var(--row);
    color: #fff;
    font-size: 13px;
    font-weight: 700;
    line-height: 1;
    transform: translate(-50%, -50%);
  }
  .held { background: color-mix(in srgb, var(--row) 25%, #fff); color: var(--text); border-style: dashed; }

  @media (height < 500px) and (width >= 560px) {  /* beside the names */
    .neck { flex: 0 1 var(--keyboard-width); width: auto; min-width: 0; margin: 0 var(--side) 0 auto; }
    .tapped { min-width: var(--least); }
  }
</style>
