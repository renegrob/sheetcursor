<!-- The bar with all the controls. -->
<script lang="ts">
  import type {Player} from "../player/player.svelte.ts";
  import {TICKS} from "../score/types.ts";
  import {t} from "../text/i18n.svelte.ts";
  import {tempoUnit} from "../timeline/beats.ts";
  import type {PedalRule} from "../timeline/pedal.ts";
  import Icon from "./Icon.svelte";
  import type {Hands, Practice} from "./practice.svelte.ts";
  import TempoNote from "./TempoNote.svelte";

  const {practice, player}: {practice: Practice; player: Player} = $props();

  const bars = $derived(practice.timeline.bars), loop = $derived(practice.loop), place = $derived(practice.place);

  const unit = $derived(tempoUnit(bars[0]?.meter ?? {beats: 4, beatType: 4}));
  const quarters = $derived(unit.ticks / TICKS);  // in the note the tempo is given in
  const tempo = $derived(Math.round(practice.tempo / quarters));
  const tempoText = $derived.by(() => {
    if (unit.note === "half") return t("{number} half notes per minute", {number: tempo});
    if (unit.note === "dotted-quarter") return t("{number} dotted quarter notes per minute", {number: tempo});
    return t("{number} quarter notes per minute", {number: tempo});
  });

  const hands: {value: Hands; label: string}[] = $derived([
    {value: "left", label: t("Left")}, {value: "both", label: t("Both")}, {value: "right", label: t("Right")},
  ]);
  const rules: {value: PedalRule; label: string}[] = $derived([
    ...(practice.timeline.pedal ? [{value: "sheet" as const, label: t("as marked on the sheet")}] : []),
    {value: "harmony", label: t("with the harmony")},
    {value: "bar", label: t("every bar")},
    {value: "bass", label: t("every bar and new bass note")},
  ]);

  // an end put beyond the other one takes that along
  const loopFrom = (from: number) => { if (loop) practice.loop = {from, to: Math.max(from, loop.to)}; };
  const loopTo = (to: number) => { if (loop) practice.loop = {from: Math.min(loop.from, to), to}; };
</script>

{#snippet barList(label: string, chosen: number, choose: (bar: number) => void)}
  <select aria-label={label} title={label} value={chosen} onchange={event => choose(Number(event.currentTarget.value))}>
    {#each bars as bar, index}<option value={index}>{bar.number}</option>{/each}
  </select>
{/snippet}

<div class="controls">
  <span class="group">
    <button data-tour="steps back" aria-label={t("Step back")} title={t("Step back (left arrow)")} onclick={() => player.back()}><Icon name="back" /></button>
    <button class="play" data-tour="play" aria-label={player.playing ? t("Pause") : t("Play")} title={t("Play or pause (space bar)")}
      onclick={() => player.playing ? player.pause() : player.play()}><Icon name={player.playing ? "pause" : "play"} /></button>
    <button data-tour="steps forward" aria-label={t("Step forward")} title={t("Step forward (right arrow)")} onclick={() => player.forward()}><Icon name="forward" /></button>
  </span>

  <span class="place">{place ? t("Bar {bar}, step {step}", place) : ""}</span>

  <span class="group">
    <button class="switch" data-tour="tempo metronome" aria-label={t("Metronome")} aria-pressed={practice.metronome} title={t("Metronome on or off (T)")}
      onclick={() => practice.metronome = !practice.metronome}><Icon name="metronome" /></button>
    <label class="group" data-tour="tempo" title={tempoText}>
      <span class="tempo" aria-hidden="true"><TempoNote note={unit.note} /> = {tempo}</span>
      <input type="range" aria-label={t("Tempo")} aria-valuetext={tempoText} min="30" max="200" value={tempo}
        oninput={event => practice.tempo = Number(event.currentTarget.value) * quarters}>
    </label>
  </span>

  <span class="group" data-tour="loop">
    <button data-tour="loop-button" aria-label={t("Loop")} aria-pressed={!!loop} title={t("Repeat a passage (L)")} onclick={() => practice.toggleLoop()}>
      <Icon name="loop" /><span class="word">{t("Loop")}</span></button>
    {#if loop}
      <span class="group">
        {t("bars")} {@render barList(t("Loop from bar"), loop.from, loopFrom)}
        {t("to")} {@render barList(t("Loop to bar"), loop.to, loopTo)}
      </span>
    {/if}
  </span>

  {#if practice.piano}
    <span class="hands" data-tour="hands" role="group" aria-label={t("Hands")} title={t("Which hand to show and play (H)")}>
      {#each hands as {value, label}}
        <button data-tour={value} aria-pressed={practice.hands === value} onclick={() => practice.hands = value}>{label}</button>
      {/each}
    </span>
  {/if}

  <span class="group last">
    {#if practice.hasVoice}
      <button class="switch" data-tour="voice" aria-label={t("Voice")} aria-pressed={practice.voice} title={t("Show or hide the voice (V)")}
        onclick={() => practice.voice = !practice.voice}><Icon name="voice" /><span class="word">{t("Voice")}</span></button>
    {/if}
    <button class="switch" data-tour="piano" aria-label={t("Piano")} aria-pressed={practice.piano}
      title={t("Show or hide the piano: notes, hands and keyboard (K)")}
      onclick={() => practice.piano = !practice.piano}><Icon name="piano" /><span class="word">{t("Piano")}</span></button>
    <button class="switch" data-tour="pedal" aria-label={t("Sustain pedal")} aria-pressed={practice.pedal} title={t("Sustain pedal on or off (P)")}
      onclick={() => practice.pedal = !practice.pedal}><Icon name="pedal" /></button>
    {#if practice.pedal}
      <select aria-label={t("When the pedal changes")} title={t("When the pedal changes")} value={practice.pedalRule}
        onchange={event => practice.pedalRule = event.currentTarget.value as PedalRule}>
        {#each rules as {value, label}}<option {value}>{label}</option>{/each}
      </select>
    {/if}
    <button aria-label={practice.sound ? t("Mute the notes") : t("Turn the notes on")} title={t("Sound of the notes on or off (M)")}
      onclick={() => practice.sound = !practice.sound}><Icon name={practice.sound ? "sound" : "mute"} /></button>
  </span>

  <p role="status">{player.silent ? t("No sound: this browser doesn't play any here.") : ""}</p>
</div>

<style>
  .controls {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    justify-content: center;
    gap: 8px 20px;
    padding: 8px var(--side);
    background: var(--panel);
  }
  .group { display: flex; align-items: center; gap: 8px; min-width: 0; }
  .last { flex-wrap: wrap; justify-content: center; }
  .place { min-width: 124px; text-align: center; }
  .tempo { display: inline-flex; align-items: center; gap: 5px; min-width: 64px; white-space: nowrap; }
  input { width: 110px; height: 44px; accent-color: var(--text); cursor: pointer; }
  p { flex-basis: 100%; margin: 0; color: var(--quiet); font-size: 14px; text-align: center; }
  p:empty { position: absolute; }  /* without room, but screen readers must know it before it speaks */

  button { display: inline-flex; align-items: center; justify-content: center; gap: 7px; min-width: 48px; padding: 0 11px; }
  button[aria-pressed="true"] { border-color: var(--text); background: var(--text); color: #fff; }
  .play { min-width: 64px; border-color: var(--text); border-radius: 24px; background: var(--text); color: #fff; }
  .switch[aria-pressed="false"] { border-style: dashed; background: none; color: var(--quiet); }
  .switch[aria-pressed="true"] { background: var(--surface); color: var(--text); }
  select { min-width: 0; padding: 0 8px; }

  .hands { display: flex; border: 1px solid var(--line); border-radius: 10px; background: var(--surface); overflow: hidden; }
  .hands button { border: 0; border-radius: 0; padding: 0 13px; }
  .hands button + button { border-left: 1px solid var(--line); }
  .hands button:focus-visible { outline-offset: -4px; }  /* else it is cut off */
  .hands button[aria-pressed="true"]:focus-visible { outline-color: var(--band); }

  @media (max-width: 1000px) {
    .controls { gap: 8px 12px; }
    .word { display: none; }
  }
  @media (max-width: 640px) {
    .controls { padding-block: 6px; }
    .place { min-width: 0; font-size: 14px; }
    input { width: 84px; }
  }
</style>
