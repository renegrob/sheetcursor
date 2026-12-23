<!-- The piano keys with the notes of a step. The names are in the note rows too, so screen readers skip the keys.
     The parent sets --keyboard-height and --keyboard-width. -->
<script lang="ts">
  import {midi} from "../score/read.ts";
  import type {Step} from "../timeline/steps.ts";
  import type {TimedNote} from "../timeline/timeline.ts";
  import {language} from "../text/i18n.svelte.ts";
  import {noteName, type NameStyle, type Pitch} from "../text/names.ts";
  import {keysFor} from "./keyboard.ts";

  interface Props {
    notes: Pitch[];  // of the whole piece
    step: Step | undefined;
    style: NameStyle;
    range?: Pitch[];  // the notes whose octaves are shown
  }
  const {notes, step, style, range = notes}: Props = $props();

  const keys = $derived(keysFor(range));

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
      name.style.visibility = name.scrollWidth > name.parentElement!.offsetWidth ? "hidden" : "";
    }
  });

  /** A name too wide for its key may break before the sharp or flat. */
  const breakable = (name: string) => name.replace(/[♯♭]+|(?<=^[A-H])(is|es|s)+$/, "\u200b$&");
</script>

<div class="keys" data-tour="notes" aria-hidden="true" bind:this={keyboard} bind:clientWidth={width}>
  {#each keys as key (key.midi)}
    {const on = $derived(lit.get(key.midi))}
    <div class={["key", key.black && "black", on?.look]} data-key={key.midi} data-row={on?.note.row}
      style:left="{key.left * 100}%" style:width="{key.width * 100}%">
      {#if on}<span>{breakable(noteName(on.note, style, language()))}</span>{/if}
    </div>
  {/each}
</div>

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
  .black {
    z-index: 1;
    height: 62%;
    border-color: #26262b;
    background: #26262b;
    font-size: 11px;
  }
  .struck { background: var(--row); border-color: var(--row); color: #fff; }
  .held { background: color-mix(in srgb, var(--row) 38%, #fff); border-color: var(--row); color: var(--text); }
  span { min-width: 0; }

  @media (height < 500px) and (width >= 560px) {  /* beside the names */
    .keys { flex: 0 1 var(--keyboard-width); width: auto; min-width: 0; margin: 0 var(--side) 0 auto; }
  }
</style>
