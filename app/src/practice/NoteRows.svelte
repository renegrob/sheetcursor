<!-- The names of the notes of a step: a row for each voice, and for each hand or the instrument. With `onpick` they are buttons, of which one is picked. -->
<script lang="ts">
  import {placesOf} from "../instruments/fingering.ts";
  import {INSTRUMENTS, sounding, type Instrument} from "../instruments/instruments.ts";
  import {midi} from "../score/read.ts";
  import type {Row} from "../score/types.ts";
  import type {Step} from "../timeline/steps.ts";
  import type {TimedNote} from "../timeline/timeline.ts";
  import Icon from "./Icon.svelte";
  import type {Line} from "./practice.svelte.ts";
  import {language, t} from "../text/i18n.svelte.ts";
  import {fullName, type NameStyle} from "../text/names.ts";

  interface Props {
    rows: Row[];
    step: Step | undefined;
    style: NameStyle;
    instrument?: Instrument;
    lines?: Line[];  // where the sheet has several for the instrument
    onneck?: (line: number) => void;  // another one should be on the neck
    picked?: TimedNote | null;
    onpick?: (note: TimedNote) => void;
  }
  const {rows, step, style, instrument = INSTRUMENTS.piano, lines = [], onneck, picked = null, onpick}: Props = $props();

  const voices = $derived(rows.filter(row => row.startsWith("V")));
  // the left hand stands on the left, as on the keyboard
  const hands = $derived((["L", "R"] as const).filter(hand => rows.includes(hand)));
  const numberOf = (row: Row) => row.startsWith("V") ? Number(row.slice(1)) : lines.find(({neck}) => neck)!.number;
  const shown: Row[] = $derived.by(() => {
    const all = [...voices, ...(instrument.hands ? hands : hands.slice(-1))];
    return lines.length ? all.sort((a, b) => numberOf(a) - numberOf(b)) : all;
  });

  function label(row: Row) {
    if (lines.length) return t("Line {number}", {number: numberOf(row)});
    if (!instrument.hands && !row.startsWith("V")) return t(instrument.row);
    if (row === "R") return t("Right");
    if (row === "L") return t("Left");
    return voices.length > 1 ? t("Voice {number}", {number: row.slice(1)}) : t("Voice");
  }

  const missing = (note: TimedNote) => instrument.view === "neck" && !note.row.startsWith("V") && !placesOf(sounding(note, instrument)).length;
  const upwards = (notes: TimedNote[]) => notes.toSorted((a, b) => midi(a) - midi(b));

  function notesOf(row: Row) {
    if (!step) return [];
    return [
      ...step.grace.map(note => ({note, look: "grace"})),  // in the order they are played
      ...upwards(step.struck).map(note => ({note, look: "struck"})),
      ...upwards(step.held).map(note => ({note, look: "held"})),
    ].filter(({note}) => note.row === row || !instrument.hands && !row.startsWith("V") && !note.row.startsWith("V"));
  }
</script>

{#snippet name(note: TimedNote, look: string)}{note.muted ? t("X, muted") : fullName(note, style, language())}{#if look !== "struck"}
  <span class="only-heard">&nbsp;{look === "held" ? t("held") : t("grace note")}</span>{/if}{/snippet}

<section data-tour="notes">
  {#each shown as row (row)}
    <div class={["row", !instrument.hands && "whole"]} role="group" aria-label={label(row)} data-row={row}>
      <b>{label(row)}</b>
      {#each notesOf(row) as {note, look}}
        {const title = $derived(look === "grace" ? t("grace note") : undefined)}
        {#if onpick}<button class={["note", look]} {title} aria-pressed={note.id === picked?.id} onclick={() => onpick(note)}>{@render name(note, look)}</button>
        {:else}<span class={["note", look]} {title}>{@render name(note, look)}</span>{/if}{#if missing(note)}<small>{t("not on the neck")}</small>{/if}
      {:else}
        <small>{t("rest")}</small>
      {/each}{#if lines.length && shown.length > 1}
        {const line = $derived(lines.find(({number}) => number === numberOf(row)))}
        {#if line?.neck}<small class="neck">{t("on the neck")}</small>{:else if line}<button class="neck" aria-label={t("Show on the neck")} title={t("Show on the neck")} onclick={() => onneck?.(line.line)}><Icon name="guitar" /><span>{t("Show on the neck")}</span></button>{/if}{/if}
    </div>
  {/each}
</section>

<style>
  section {
    display: grid;
    grid-template-columns: 1fr 1fr;
    gap: 4px 28px;
    padding: 10px max(var(--side), (100% - max(600px, var(--keyboard-width))) / 2);
    border-top: 1px solid var(--line);
    background: var(--surface);
  }
  .row { display: flex; flex-wrap: wrap; align-items: center; gap: 8px; min-width: 0; min-height: 46px; }
  .row[data-row="L"] { grid-column: 1; }
  .row[data-row="R"] { grid-column: 2; }
  .row[data-row^="V"], .row.whole[data-row] { grid-column: 1 / -1; }
  b { min-width: 52px; color: var(--row); font-size: 15px; }
  small { color: var(--quiet); font-size: 14px; }
  .note {
    display: inline-flex;
    align-items: center;
    justify-content: center;
    min-width: 46px;
    min-height: 42px;
    padding: 0 10px;
    border: 2px solid var(--row);
    border-radius: 10px;
    background: var(--row);
    color: #fff;
    font-size: 21px;
    font-weight: 700;
  }
  .neck { margin-left: auto; }
  button.neck { display: inline-flex; align-items: center; gap: 6px; min-height: 36px; padding: 0 10px; font-size: 14px; }
  .held { border-style: dashed; background: none; color: var(--row); }
  .note[aria-pressed="true"] { box-shadow: 0 0 0 2px var(--surface), 0 0 0 4px var(--text); }
  .grace { min-width: 34px; min-height: 32px; padding: 0 7px; font-size: 15px; }

  @media (width < 680px), (height < 500px) {
    section { grid-template-columns: minmax(0, 1fr); gap: 0; padding: 4px var(--side); }
    .row { min-height: 42px; gap: 6px; }
    .note { min-width: 40px; min-height: 36px; padding: 0 8px; font-size: 18px; }
    .grace { min-width: 30px; min-height: 28px; font-size: 14px; }
    button.neck { padding: 0 8px; }
    button.neck span { display: none; }
    .row[data-row] { grid-column: 1; }
    .row[data-row="L"] { order: 1; }  /* below the right hand, as on the sheet */
  }
  @media (height < 600px) and (width < 560px) {
    section { padding-block: 2px; }
    .row { min-height: 32px; gap: 5px; }
    button.neck { min-height: 30px; }
    .note { min-width: 38px; min-height: 30px; padding: 0 5px; font-size: 16px; }  /* four beside each other */
  }
  @media (height < 500px) and (width >= 560px) {  /* beside the keyboard */
    section { flex: 1 0 34%; align-content: center; padding-block: 0; border-top: 0; }
    .row { min-height: 30px; }
    button.neck { min-height: 28px; }
    .note { min-width: 34px; min-height: 28px; padding: 0 6px; font-size: 17px; }
  }
</style>
