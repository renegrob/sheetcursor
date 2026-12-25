<!-- The bar with all the controls. -->
<script lang="ts">
  import type {PlayAlong} from "../along/along.svelte.ts";
  import AlongButton from "../along/AlongButton.svelte";
  import type {Midi} from "../midi/midi.svelte.ts";
  import type {Settings} from "../settings/settings.svelte.ts";
  import type {NameStyle} from "../text/names.ts";
  import type {Player} from "../player/player.svelte.ts";
  import {VOICINGS} from "../player/voicings.ts";
  import {TICKS} from "../score/types.ts";
  import {t} from "../text/i18n.svelte.ts";
  import {tempoUnit} from "../timeline/beats.ts";
  import InstrumentButton from "../instruments/InstrumentButton.svelte";
  import Icon from "./Icon.svelte";
  import NoteSign from "./NoteSign.svelte";
  import PedalButton from "./PedalButton.svelte";
  import type {Hands, Practice} from "./practice.svelte.ts";

  const {practice, player, along, midi, settings, style}: {practice: Practice; player: Player; along: PlayAlong; midi: Midi; settings: Settings; style: NameStyle} = $props();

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

  const status = $derived.by(() => {
    const {failed} = VOICINGS[practice.soundId];
    if (player.silent) return t("No sound: this browser doesn't play any here.");
    if (player.gap) return t("Page {page} isn't ready yet. Once it is, you can play on.", {page: player.gap.number});
    const {message} = along;
    if (message) return t(message.text, message.values);
    return player.soundMissing && failed ? t(failed) : "";
  });

  // an end put beyond the other one takes that along
  const loopFrom = (from: number) => { if (loop) practice.loop = {from, to: Math.max(from, loop.to)}; };
  const loopTo = (to: number) => { if (loop) practice.loop = {from: Math.min(loop.from, to), to}; };
</script>

{#snippet barList(label: string, chosen: number, choose: (bar: number) => void)}
  <select aria-label={label} title={label} value={chosen} onchange={event => choose(Number(event.currentTarget.value))}>
    {#each bars as bar, index}<option value={index}>{bar.number}</option>{/each}
  </select>
{/snippet}

<div class={["controls", loop && "looping", practice.hasVoice && "voiced"]}>
  <span class="group">
    <button data-tour="steps back" aria-label={t("Step back")} title={t("Step back (left arrow)")} onclick={() => player.back()}><Icon name="back" /></button>
    <button class="play" data-tour="play" aria-label={player.playing ? t("Pause") : t("Play")} title={t("Play or pause (space bar)")}
      onclick={() => player.playing ? player.pause() : player.play()}><Icon name={player.playing ? "pause" : "play"} /></button>
    <button data-tour="steps forward" aria-label={t("Step forward")} title={t("Step forward (right arrow)")} onclick={() => player.forward()}><Icon name="forward" /></button>
  </span>

  <span class="place">{#if place}{place.step === null ? t("Bar {bar}, rest", {bar: place.bar}) : t("Bar {bar}, step {step}", {bar: place.bar, step: place.step})}{/if}</span>

  <span class="group">
    <button class="switch" data-tour="tempo metronome" aria-label={t("Metronome")} aria-pressed={practice.metronome} title={t("Metronome on or off (T)")}
      onclick={() => practice.metronome = !practice.metronome}><Icon name="metronome" /></button>
    <label class="group" data-tour="tempo" title={tempoText}>
      <span class="tempo" aria-hidden="true"><NoteSign value={unit.note === "half" ? 2 : 4} dotted={unit.note === "dotted-quarter"} /> = {tempo}</span>
      <input type="range" aria-label={t("Tempo")} aria-valuetext={tempoText} min="30" max="200" value={tempo}
        oninput={event => practice.tempo = Number(event.currentTarget.value) * quarters}>
    </label>
  </span>

  <span class="group" data-tour="loop">
    <button data-tour="loop-button" aria-label={t("Loop")} aria-pressed={!!loop} title={t("Repeat a passage (L)")} onclick={() => practice.toggleLoop()}>
      <Icon name="loop" /><span class="word">{t("Loop")}</span></button>
    {#if loop}
      <span class="group">
        <span class="unit">{t("bars")}</span> {@render barList(t("Loop from bar"), loop.from, loopFrom)}
        {t("to")} {@render barList(t("Loop to bar"), loop.to, loopTo)}
      </span>
    {/if}
  </span>

  <span class="group">
    {#if practice.lines.length}
      <span class="group lines" role="group" aria-label={t("Lines")}>
        <span class="word" aria-hidden="true">{t("Lines")}</span>
        {#each practice.lines as {line, number, tab, on} (line)}
          <button aria-label={tab ? t("Line {number}: fret numbers", {number}) : t("Line {number}: notes", {number})} aria-pressed={on}
            title={t("Show and play line {number} or not ({number})", {number})} onclick={() => practice.toggleLine(line)}>{number}</button>
        {/each}
      </span>
    {:else if practice.hasVoice}
      <button class="switch" data-tour="voice" aria-label={t("Voice")} aria-pressed={practice.voice} title={t("Show or hide the voice (V)")}
        onclick={() => practice.voice = !practice.voice}><Icon name="voice" /><span class="word">{t("Voice")}</span></button>
    {/if}
    <InstrumentButton {practice} />
  </span>

  {#if practice.instrumentShown && practice.instrument.hands}
    <span class="hands" data-tour="hands" role="group" aria-label={t("Hands")} title={t("Which hand to show and play (H)")}>
      {#each hands as {value, label}}
        <button data-tour={value} aria-pressed={practice.hands === value} onclick={() => practice.hands = value}>{label}</button>
      {/each}
    </span>
  {/if}

  <span class="group">
    {#if along.possible}<AlongButton {along} {midi} {settings} {style} fifths={practice.step ? practice.keyAt(practice.step.bar) : 0} />{/if}
    {#if practice.instrument.pedal}<PedalButton {practice} />{/if}
    <button aria-label={practice.sound ? t("Mute the notes") : t("Turn the notes on")} title={t("Sound of the notes on or off (M)")}
      onclick={() => practice.sound = !practice.sound}><Icon name={practice.sound ? "sound" : "mute"} /></button>
  </span>

  <p role="status">{status}</p>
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
  .lines { gap: 4px; }
  .lines .word { margin-right: 4px; }
  .lines button { min-width: 44px; padding: 0; font-weight: 700; }
  .lines button[aria-pressed="false"] { border-style: dashed; background: none; color: var(--quiet); }
  select { min-width: 0; padding: 0 8px; }

  .hands { display: flex; border: 1px solid var(--line); border-radius: 10px; background: var(--surface); overflow: hidden; }
  .hands button { border: 0; border-radius: 0; padding: 0 13px; }
  .hands button + button { border-left: 1px solid var(--line); }
  .hands button:focus-visible { outline-offset: -4px; }  /* else it is cut off */
  .hands button[aria-pressed="true"]:focus-visible { outline-color: var(--band); }

  @media (width < 1600px) {  /* the voice button and the ends of the loop need room */
    .controls { gap: 8px 12px; }
    :is(.voiced, .looping) :global(.word) { display: none; }
    .looping input { width: 90px; }
  }
  @media (1360px <= width < 1600px) {
    .hands button { padding: 0 8px; }
    .voiced input { width: 94px; }
    .looping input { width: 54px; }
    .looping { gap: 8px 6px; }
    .looping .hands button { padding: 0 6px; }
    .looping select { padding: 0 2px; }
    .voiced.looping .group { gap: 4px; }
    .voiced.looping .unit { display: none; }
  }
  @media (width < 1360px) {
    .controls :global(.word) { display: none; }
  }
  @media (width < 680px), (height < 500px) {
    .controls { gap: 4px 6px; padding-block: 4px; }
    .group { gap: 6px; }
    .place { min-width: 100px; font-size: 14px; }
    button, select { min-width: 44px; padding: 0 6px; font-size: 14px; }
    .hands button { padding: 0 8px; }
    .play { min-width: 60px; }
    .tempo { min-width: 60px; font-size: 14px; }
    input { width: 80px; }
  }
  @media (height < 500px) and (width < 800px) {
    .unit { display: none; }
    .hands button { padding: 0 5px; }
    .voiced.looping .hands button { font-size: 12px; }
    .voiced.looping, .voiced.looping .group { gap: 4px; }
    .voiced.looping :is(select, button:not(.play)) { padding: 0 2px; }
  }
  @media (width < 420px) {
    .hands button { padding: 0 4px; font-size: 13px; }
    input { width: 66px; }
    .voiced input { width: 48px; }
    .voiced.looping .group { gap: 3px; }
  }
  @media (width < 360px) {
    .controls { gap: 4px; padding-inline: 4px; }
    .group { gap: 4px; }
    .unit { display: none; }
    .hands button { padding: 0 3px; font-size: 12px; }
    input, .voiced input { width: 46px; }
  }
</style>
