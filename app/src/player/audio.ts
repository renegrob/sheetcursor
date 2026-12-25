// The sound: recordings of the instrument and a woodblock, or simple tones until those are loaded or if they fail.
import type {SoundId} from "../instruments/instruments.ts";
import {amplifier} from "./amplifier.ts";
import type {Sound} from "./plan.ts";
import {Recordings, type Sounds} from "./recordings.ts";
import {VOICINGS} from "./voicings.ts";

export interface Output {
  now(): number;  // seconds, on a clock that always runs
  use(sound: SoundId): void;  // for the notes from now on
  load(): Promise<boolean>;  // whether the recordings of that sound are there then
  ready(): Promise<void>;
  note(s: Sound, at: number): void;  // at: on the clock of now()
  click(first: boolean, at: number): void;
  volume(notes: boolean, clicks: boolean): void;
  stretch(from: number, factor: number): void;  // what still sounds after `from` lasts longer or shorter from there on
  cut(at: number): void;  // what still sounds then ends there
  press(midi: number): void;  // sounds from now until it is released
  release(midi: number): void;
  drop(): void;  // what hasn't begun yet doesn't come
  silence(): void;
  idle(): void;  // nothing more is planned until the next ready(): once all is quiet, the sound may rest
  close(): void;
}

interface Tone {
  recording?: {buffer: AudioBuffer; rate: number; loop?: [number, number]};
  frequency: number;  // of the simple tone
  length: number;
  least: number;  // it sounds at least this long
  loudness: number;
  fade: number;
}
interface Voice {
  click: boolean;
  source: AudioScheduledSourceNode;
  gain: AudioParam;
  at: number;
  end: number;  // in the music
  least: number;
  release: number;  // when it begins to fade out
  fade: number;
  loudness: number;
  simple?: {at: number; level: number};  // a simple tone gets quieter from here until its release
}

const ATTACK = 0.005, QUIET = 0.001;
const HELD = 30;  // seconds that a pressed key can sound at most
const REST = 5000;  // milliseconds without a sound until the audio clock rests
const SETTLE = 300;  // milliseconds to wait for a rest that is just beginning; less than the player's patience

/** How loud a voice is at a time. Not every browser can tell while the loudness changes. */
function levelOf({at, release, fade, loudness, simple}: Voice, time: number) {
  if (!simple) return time < release ? loudness : loudness * Math.exp((release - time) / fade);
  if (time < simple.at) return simple.level * Math.max(0, time - at) / ATTACK;
  return simple.level * (QUIET / simple.level) ** Math.min(1, (time - simple.at) / (release - simple.at));
}

/** Plays into an audio context, at times of its clock. */
export class Mixer {
  #context: BaseAudioContext;
  #sounds: Sounds;
  #notes: GainNode;
  #clicks: GainNode;
  #sound: SoundId = "upright";
  #amplifier?: AudioNode;
  #voices = new Set<Voice>();
  #pressed = new Map<number, Voice>();

  constructor(context: BaseAudioContext, sounds: Sounds) {
    this.#context = context;
    this.#sounds = sounds;
    const limiter = context.createDynamicsCompressor();
    limiter.connect(context.destination);
    [this.#notes, this.#clicks] = [context.createGain(), context.createGain()];
    this.#notes.connect(limiter);
    this.#clicks.connect(limiter);
  }

  /** Whether something sounds or is planned. */
  get busy() { return this.#voices.size > 0; }

  /** Changes the sound. What still has the one before ends softly, and the beat goes on. */
  use(sound: SoundId) {
    if (sound === this.#sound) return;
    this.#sound = sound;
    const now = this.#context.currentTime;
    for (const voice of this.#voices) if (!voice.click && voice.at <= now && voice.end > now) this.#endAt(voice, now);
  }

  /** Where the notes of a sound go. */
  #inputOf(sound: SoundId) {
    const {amplified} = VOICINGS[sound];
    if (!amplified || !this.#sounds[sound]) return this.#notes;
    if (!this.#amplifier) {
      const {input, output} = amplifier(this.#context);
      output.connect(new GainNode(this.#context, {gain: amplified})).connect(this.#notes);
      this.#amplifier = input;
    }
    return this.#amplifier;
  }

  note(midi: number, at: number, length: number): Voice {
    const {loudness, least, fade} = VOICINGS[this.#sound];
    const nearest = this.#sounds[this.#sound]?.reduce((a, b) => Math.abs(b.midi - midi) < Math.abs(a.midi - midi) ? b : a);
    return this.#play(this.#inputOf(this.#sound), at, {
      recording: nearest && {...nearest, rate: 2 ** ((midi - nearest.midi) / 12)},
      frequency: 440 * 2 ** ((midi - 69) / 12), length, least, loudness: nearest ? loudness : 0.25, fade,
    });
  }

  press(midi: number) {
    this.release(midi);
    this.#pressed.set(midi, this.note(midi, this.#context.currentTime, HELD));
  }

  release(midi: number) {
    const voice = this.#pressed.get(midi), now = this.#context.currentTime;
    this.#pressed.delete(midi);
    if (voice && this.#voices.has(voice) && voice.end > now) this.#endAt(voice, now);
  }

  drop() {
    for (const voice of this.#voices) {
      if (voice.at <= this.#context.currentTime) continue;
      voice.source.stop();
      this.#voices.delete(voice);
    }
  }

  click(first: boolean, at: number) {
    const {wood} = this.#sounds;
    this.#play(this.#clicks, at, {
      recording: wood && {buffer: wood, rate: first ? 1.33 : 1},
      frequency: first ? 1760 : 1175, length: 0, least: 0.2, loudness: first ? 0.7 : 0.5, fade: 0.02,
    });
  }

  volume(notes: boolean, clicks: boolean) {
    this.#notes.gain.value = Number(notes);
    this.#clicks.gain.value = Number(clicks);
  }

  stretch(from: number, factor: number) {
    for (const voice of this.#voices) if (voice.end > from) this.#endAt(voice, from + (voice.end - from) * factor);
  }

  cut(at: number) {
    for (const voice of this.#voices) if (voice.end > at) this.#endAt(voice, at);
  }

  /** Moves the end of a voice that was planned already. */
  #endAt(voice: Voice, end: number) {
    const now = this.#context.currentTime;
    const {source, gain, at, least, simple, fade} = voice, before = voice.release;
    const start = simple && Math.max(now, simple.at), level = levelOf(voice, start ?? now);
    voice.end = end;
    voice.release = Math.max(now, at + least, voice.end);
    if (simple) {
      gain.cancelScheduledValues(start!);
      if (now < simple.at) gain.linearRampToValueAtTime(level, simple.at);
      else gain.setValueAtTime(level, now);
      voice.simple = {at: start!, level};
      gain.exponentialRampToValueAtTime(QUIET, voice.release);
    } else {
      gain.cancelScheduledValues(before);
      gain.setTargetAtTime(0, voice.release, fade);
    }
    source.stop(voice.release + 6 * fade);
  }

  /** Lifts the keys: what sounds fades out quickly, what is planned doesn't come. */
  silence() {
    const now = this.#context.currentTime;
    for (const voice of this.#voices) {
      if (voice.at > now) voice.source.stop();
      else {
        voice.gain.cancelScheduledValues(now);
        voice.gain.setValueAtTime(levelOf(voice, now), now);
        voice.gain.setTargetAtTime(0, now, 0.06);
      }
    }
    this.#voices.clear();
  }

  #play(to: AudioNode, planned: number, {recording, frequency, length, least, loudness, fade}: Tone): Voice {
    const context = this.#context, at = Math.max(context.currentTime, planned), node = context.createGain(), {gain} = node;
    const end = at + length, release = at + Math.max(least, length);
    let source: AudioBufferSourceNode | OscillatorNode;
    if (recording) {
      source = context.createBufferSource();
      source.buffer = recording.buffer;
      source.playbackRate.value = recording.rate;
      if (recording.loop) {
        source.loop = true;
        [source.loopStart, source.loopEnd] = recording.loop;
      }
      gain.setValueAtTime(loudness, at);
      gain.setTargetAtTime(0, release, fade);
    } else {
      source = context.createOscillator();
      source.type = "triangle";
      source.frequency.value = frequency;
      gain.setValueAtTime(0, at);
      gain.linearRampToValueAtTime(loudness / 2, at + ATTACK);
      gain.exponentialRampToValueAtTime(QUIET, release);
    }
    source.connect(node).connect(to);
    source.start(at);
    source.stop(release + 6 * fade);
    const voice: Voice = {click: to === this.#clicks, source, gain, at, end, least, release, fade, loudness,
      simple: recording ? undefined : {at: at + ATTACK, level: loudness / 2}};
    this.#voices.add(voice);
    source.onended = () => this.#voices.delete(voice);
    return voice;
  }
}

/** The computer's own sound. Browsers allow it only after the user pressed something, so it begins with ready(). */
export class AudioOutput implements Output {
  #recordings: Recordings;
  #sound: SoundId = "upright";
  #context?: AudioContext;
  #mixer?: Mixer;
  #volume: [boolean, boolean] = [true, false];
  // Between the audio clock and the computer's. Measured once each time the audio clock starts, so that the beat follows
  // the audio clock alone while there is sound, and still goes on without.
  #shift: number | null = null;
  #closed = false;
  #restTimer?: ReturnType<typeof setTimeout>;
  #resting?: Promise<void>;  // settled once the audio clock stands still; undefined while it is wanted

  constructor(base: string) {
    this.#recordings = new Recordings(base);
  }

  use(sound: SoundId) {
    this.#sound = sound;
    this.#mixer?.use(sound);
  }

  /** Fetches what isn't there yet. ready() does it too, so this is to have it earlier. */
  load() {
    void this.#recordings.loadWood();
    return this.#recordings.load(this.#sound);
  }

  now() {
    const clock = performance.now() / 1000, shift = this.#measure();
    return shift === null ? clock : this.#context!.currentTime - shift;
  }

  async ready() {
    clearTimeout(this.#restTimer);
    if (!this.#context) {
      this.#context = new AudioContext();
      this.#mixer = new Mixer(this.#context, this.#recordings.loaded);
      this.#mixer.use(this.#sound);
      void this.load();
      this.#mixer.volume(...this.#volume);
    }
    let resumed = this.#context.resume();  // at once, while the browser still sees the click
    if (this.#resting) {
      resumed.catch(() => {});  // the second one tells whether it worked
      await Promise.race([this.#resting, new Promise(done => setTimeout(done, SETTLE))]);
      resumed = this.#context.resume();  // again, for a rest that was only just beginning
      this.#resting = undefined;
      this.#shift = null;
    }
    await resumed;
  }

  note({at: from, until, midi}: Sound, at: number) {
    const shift = this.#measure();
    if (shift !== null) this.#mixer!.note(midi, at + shift, until - from);
  }

  click(first: boolean, at: number) {
    const shift = this.#measure();
    if (shift !== null) this.#mixer!.click(first, at + shift);
  }

  volume(notes: boolean, clicks: boolean) {
    this.#volume = [notes, clicks];
    this.#mixer?.volume(notes, clicks);
  }

  stretch(from: number, factor: number) {
    const shift = this.#measure();
    if (shift !== null) this.#mixer!.stretch(from + shift, factor);
  }

  cut(at: number) {
    const shift = this.#measure();
    if (shift !== null) this.#mixer!.cut(at + shift);
  }

  press(midi: number) {
    if (this.#measure() !== null) this.#mixer!.press(midi);
  }

  release(midi: number) { this.#mixer?.release(midi); }
  drop() { this.#mixer?.drop(); }

  silence() {
    this.#mixer?.silence();
  }

  /** A running audio clock costs battery, also in silence. */
  idle() {
    clearTimeout(this.#restTimer);
    if (this.#closed) return;
    this.#restTimer = setTimeout(() => {
      if (this.#mixer?.busy) this.idle();
      else this.#resting = this.#context?.suspend().catch(() => {});
    }, REST);
  }

  close() {
    this.#closed = true;
    clearTimeout(this.#restTimer);
    this.#mixer?.silence();
    if (this.#context?.state !== "closed") void this.#context?.close();
  }

  /** null while the audio clock stands still; notes planned then would all sound at once later. */
  #measure() {
    if (this.#context?.state !== "running") this.#shift = null;
    else this.#shift ??= this.#context.currentTime - performance.now() / 1000;
    return this.#shift;
  }
}
