<!-- The piano keys with the notes of a step. The names are in the note rows too, so screen readers skip the keys.
     With `ontap` a tap on a key says which one it is, and the keys are wide enough for a finger; what doesn't fit is scrolled to.
     The parent sets --keyboard-height and --keyboard-width. -->
<script lang="ts">
  import type {Played} from "../along/step.ts";
  import {midi} from "../score/read.ts";
  import type {Step} from "../timeline/steps.ts";
  import type {TimedNote} from "../timeline/timeline.ts";
  import {language} from "../text/i18n.svelte.ts";
  import {noteName, type NameStyle, type Pitch} from "../text/names.ts";
  import {keysFor} from "./keyboard.ts";
  import SideScroll, {show} from "./SideScroll.svelte";

  interface Props {
    notes: Pitch[];  // of the whole piece
    step: Step | undefined;
    style: NameStyle;
    range?: Pitch[];  // the notes whose octaves are shown
    played?: Played | null;  // on a MIDI keyboard
    ontap?: (midi: number) => void;
  }
  const {notes, step, style, range = notes, played = null, ontap}: Props = $props();

  const keys = $derived(keysFor(range, ontap ? 1 : 0));

  /** The note that lights each key: struck before held, then right before left before the voices. */
  const lit = $derived.by(() => {
    const lit = new Map<number, {note: TimedNote; look: string}>();
    for (const look of ["struck", "held"] as const) {
      for (const row of ["R", "L", "V"]) {
        for (const note of step?.[look] ?? []) {
          if (note.row[0] === row && !lit.has(midi(note))) lit.set(midi(note), {note, look});
        }
      }
    }
    return lit;
  });

  let keyboard: HTMLElement, width = $state(0);
  // a name that doesn't fit its key, even broken, is not shown; the note rows have all names
  $effect(() => {
    void [width, keys, lit, style, language()];
    for (const name of keyboard.querySelectorAll("span")) {
      name.style.visibility = name.scrollWidth > name.parentElement!.clientWidth ? "hidden" : "";
    }
  });

  // the first of the lit keys stays in sight
  $effect(() => {
    void [width, lit];
    const key = ontap && keyboard.querySelector<HTMLElement>(".struck");
    if (key) show(key);
  });

  function tap({target}: MouseEvent) {
    const key = (target as Element).closest<HTMLElement>("[data-key]");
    if (key) ontap?.(Number(key.dataset.key));
  }

  /** A name too wide for its key may break before the sharp or flat. */
  const breakable = (name: string) => name.replace(/[♯♭]+|(?<=^[A-H])(is|es|s)+$/, "\u200b$&");
</script>

<SideScroll on={!!ontap}>
<!-- svelte-ignore a11y_click_events_have_key_events, a11y_no_static_element_interactions (the correcting bar does the same) -->
<div class={["keys", ontap && "tapped"]} data-tour="notes" aria-hidden="true" bind:this={keyboard} bind:clientWidth={width} onclick={ontap && tap}
  style:--least="{keys.filter(key => !key.black).length * 34}px">
  {#each keys as key (key.midi)}
    {const on = $derived(lit.get(key.midi))}
    {const right = $derived(played?.right.has(key.midi)), wrong = $derived(played?.wrongNow.has(key.midi))}
    <div class={["key", key.black && "black", on?.look, right && "right", wrong && "wrong"]} data-key={key.midi} data-row={on?.note.row}
      style:left="{key.left * 100}%" style:width="{key.width * 100}%">
      {#if right || wrong}<i>{right ? "✓" : "×"}</i>{/if}
      {#if on}<span>{breakable(noteName(on.note, style, language()))}</span>{/if}
    </div>
  {/each}
</div>
</SideScroll>

<style>
  .keys {
    position: relative;
    height: var(--keyboard-height);
    width: min(100% - 2 * var(--side), var(--keyboard-width));
    margin: 0 auto;
    touch-action: manipulation;
  }
  .key {
    position: absolute;
    top: 0;
    height: 100%;
    display: flex;
    align-items: end;
    justify-content: center;
    padding-bottom: 5px;
    border: 1px solid #9b968a;
    border-radius: 0 0 6px 6px;
    background: var(--surface);
    font-size: 13px;
    font-weight: 700;
    line-height: 1.1;
    text-align: center;
  }
  .tapped { min-width: var(--least); cursor: pointer; }
  .tapped .key:hover { box-shadow: inset 0 0 0 3px var(--band); }
  .black {
    z-index: 1;
    height: 62%;
    border-color: #26262b;
    background: #26262b;
    font-size: 11px;
  }
  .struck { background: var(--row); border-color: var(--row); color: #fff; }
  .held { background: color-mix(in srgb, var(--row) 38%, #fff); border-color: var(--row); color: var(--text); }
  .right { background: var(--good-light); border-color: var(--good); color: var(--good); }
  .wrong { background: var(--wrong-light); border-color: var(--wrong); color: var(--wrong); }
  i { position: absolute; z-index: 2; bottom: 24px; font: 700 20px/1 sans-serif; }  /* above the black keys beside it */
  .black i { font-size: 16px; }
  span { min-width: 0; }

  @media (height < 500px) and (width >= 560px) {  /* beside the names */
    .keys { flex: 0 1 var(--keyboard-width); width: auto; min-width: 0; margin: 0 var(--side) 0 auto; }
    .tapped { min-width: var(--least); }
  }
</style>
