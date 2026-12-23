// The sound: piano recordings and a woodblock, or simple tones until those are loaded or if they fail.
import type {Sound} from "./plan.ts";

export interface Output {
  now(): number;  // seconds, on a clock that always runs
  ready(): Promise<void>;
  note(s: Sound, at: number): void;  // at: on the clock of now()
  click(first: boolean, at: number): void;
  volume(notes: boolean, clicks: boolean): void;
  silence(): void;
}

interface Recording { midi: number; buffer: AudioBuffer; loop?: [number, number] }
export interface Sounds { piano?: Recording[]; wood?: AudioBuffer }

/** The sounds are filled in once they are loaded; what can't be loaded stays missing. `base` ends with a slash. */
export function loadSounds(base: string): Sounds & {loaded: Promise<unknown>} {
  const decoder = new OfflineAudioContext(1, 1, 44100);
  const get = async (file: string) => {
    const response = await fetch(base + file);
    if (!response.ok) throw new Error(`${file}: ${response.status}`);
    return response;
  };
  const decode = async (file: string) => decoder.decodeAudioData(await (await get(file)).arrayBuffer());
  const piano = async () => {
    const list: {midi: number; file: string; loop?: [number, number]}[] = await (await get("sounds.json")).json();
    // all or none: a far recording at another speed would sound worse than the simple tone
    sounds.piano = await Promise.all(list.map(async ({midi, file, loop}) => ({midi, loop, buffer: await decode(file)})));
  };
  const wood = async () => { sounds.wood = await decode("woodblock.flac"); };
  const sounds: Sounds & {loaded: Promise<unknown>} = {piano: undefined, wood: undefined, loaded: Promise.resolve()};
  sounds.loaded = Promise.allSettled([piano(), wood()]);
  return sounds;
}

interface Tone {
  recording?: {buffer: AudioBuffer; rate: number; loop?: [number, number]};
  frequency: number;  // of the simple tone
  length: number;
  loudness: number;
  fade: number;
}
interface Voice { source: AudioScheduledSourceNode; gain: GainNode; at: number }

/** Plays into an audio context, at times of its clock. */
export class Mixer {
  #context: BaseAudioContext;
  #sounds: Sounds;
  #notes: GainNode;
  #clicks: GainNode;
  #voices = new Set<Voice>();

  constructor(context: BaseAudioContext, sounds: Sounds) {
    this.#context = context;
    this.#sounds = sounds;
    const limiter = context.createDynamicsCompressor();
    limiter.connect(context.destination);
    [this.#notes, this.#clicks] = [context.createGain(), context.createGain()];
    this.#notes.connect(limiter);
    this.#clicks.connect(limiter);
  }

  note(midi: number, at: number, length: number) {
    const nearest = this.#sounds.piano?.reduce((a, b) => Math.abs(b.midi - midi) < Math.abs(a.midi - midi) ? b : a);
    this.#play(this.#notes, at, {
      recording: nearest && {...nearest, rate: 2 ** ((midi - nearest.midi) / 12)},
      frequency: 440 * 2 ** ((midi - 69) / 12), length: Math.max(0.25, length), loudness: 0.25, fade: 0.12,
    });
  }

  click(first: boolean, at: number) {
    const {wood} = this.#sounds;
    this.#play(this.#clicks, at, {
      recording: wood && {buffer: wood, rate: first ? 1.33 : 1},
      frequency: first ? 1760 : 1175, length: 0.2, loudness: first ? 0.7 : 0.5, fade: 0.02,
    });
  }

  volume(notes: boolean, clicks: boolean) {
    this.#notes.gain.value = Number(notes);
    this.#clicks.gain.value = Number(clicks);
  }

  /** Lifts the keys: what sounds fades out quickly, what is planned doesn't come. */
  silence() {
    const now = this.#context.currentTime;
    for (const {source, gain, at} of this.#voices) {
      if (at > now) source.stop();
      else {
        gain.gain.cancelScheduledValues(now);
        gain.gain.setTargetAtTime(0, now, 0.06);
      }
    }
    this.#voices.clear();
  }

  #play(to: GainNode, planned: number, {recording, frequency, length, loudness, fade}: Tone) {
    const context = this.#context, at = Math.max(context.currentTime, planned), gain = context.createGain();
    let source: AudioBufferSourceNode | OscillatorNode;
    if (recording) {
      source = context.createBufferSource();
      source.buffer = recording.buffer;
      source.playbackRate.value = recording.rate;
      if (recording.loop) {
        source.loop = true;
        [source.loopStart, source.loopEnd] = recording.loop;
      }
      gain.gain.setValueAtTime(loudness, at);
      gain.gain.setTargetAtTime(0, at + length, fade);
    } else {
      source = context.createOscillator();
      source.type = "triangle";
      source.frequency.value = frequency;
      gain.gain.setValueAtTime(0, at);
      gain.gain.linearRampToValueAtTime(loudness / 2, at + 0.005);
      gain.gain.exponentialRampToValueAtTime(0.001, at + length);
    }
    source.connect(gain).connect(to);
    source.start(at);
    source.stop(at + length + 6 * fade);
    const voice = {source, gain, at};
    this.#voices.add(voice);
    source.onended = () => this.#voices.delete(voice);
  }
}

/** The computer's own sound. Browsers allow it only after the user pressed something, so it begins with ready(). */
export class AudioOutput implements Output {
  #sounds: Sounds;
  #context?: AudioContext;
  #mixer?: Mixer;
  #volume: [boolean, boolean] = [true, false];
  // Between the audio clock and the computer's. Measured once each time the audio clock starts, so that the beat follows
  // the audio clock alone while there is sound, and still goes on without.
  #shift: number | null = null;

  constructor(base: string) {
    this.#sounds = loadSounds(base);
  }

  now() {
    const clock = performance.now() / 1000, shift = this.#measure();
    return shift === null ? clock : this.#context!.currentTime - shift;
  }

  async ready() {
    if (!this.#context) {
      this.#context = new AudioContext();
      this.#mixer = new Mixer(this.#context, this.#sounds);
      this.#mixer.volume(...this.#volume);
    }
    await this.#context.resume();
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

  silence() {
    this.#mixer?.silence();
  }

  /** null while the audio clock stands still; notes planned then would all sound at once later. */
  #measure() {
    if (this.#context?.state !== "running") this.#shift = null;
    else this.#shift ??= this.#context.currentTime - performance.now() / 1000;
    return this.#shift;
  }
}
