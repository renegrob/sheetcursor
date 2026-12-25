// Loads the recordings of the sounds and of the metronome's woodblock, each once it is wanted.
import type {SoundId} from "../instruments/instruments.ts";
import {fetchOwn} from "../offline/page.ts";
import {VOICINGS} from "./voicings.ts";

export interface Recording { midi: number; buffer: AudioBuffer; loop?: [number, number] }
/** What is loaded. All recordings of a sound or none: a far one at another speed would sound worse than a simple tone. */
export type Sounds = Partial<Record<SoundId, Recording[]>> & {wood?: AudioBuffer};

interface Listed { midi: number; file: string; loop?: [number, number] }

const KEPT = "sheetcursor-sounds";  // the cache of the service worker for the sounds that not everybody gets

export class Recordings {
  readonly loaded: Sounds = {};
  #base: string;
  #loading = new Map<string, Promise<boolean>>();
  #decoder = new OfflineAudioContext(1, 1, 44100);

  /** `base` ends with a slash. */
  constructor(base: string) { this.#base = base; }

  /** Whether the sound is there then. What failed is tried again the next time. */
  load(sound: SoundId): Promise<boolean> {
    return this.#once(sound, async () => {
      const folder = VOICINGS[sound].folder, list: Listed[] = await (await this.#get(`${folder}sounds.json`)).json();
      this.loaded[sound] = await Promise.all(list.map(async ({midi, file, loop}) => ({midi, loop, buffer: await this.#decode(folder + file)})));
    });
  }

  loadWood(): Promise<boolean> {
    return this.#once("wood", async () => { this.loaded.wood = await this.#decode("woodblock.flac"); });
  }

  #once(what: string, work: () => Promise<void>): Promise<boolean> {
    if (!this.#loading.has(what)) {
      this.#loading.set(what, work().then(() => true, () => {
        this.#loading.delete(what);
        return false;
      }));
    }
    return this.#loading.get(what)!;
  }

  async #get(file: string) {
    const response = await fetchOwn(this.#base + file);
    if (!response.ok) throw new Error(`${file}: ${response.status}`);
    return response;
  }
  async #decode(file: string) { return this.#decoder.decodeAudioData(await (await this.#get(file)).arrayBuffer()); }
}

/** Whether a sound needs no download: everybody has it, or all of it is kept on the device. */
export async function isKept(sound: SoundId, base = "sounds/"): Promise<boolean> {
  const {folder, size} = VOICINGS[sound];
  if (!size) return true;
  try {
    const cache = await caches.open(KEPT), address = (file: string) => new URL(base + folder + file, document.baseURI).href;
    const list: Listed[] | undefined = await (await cache.match(address("sounds.json")))?.json(), kept = new Set((await cache.keys()).map(({url}) => url));
    return !!list?.every(({file}) => kept.has(address(file)));
  } catch {
    return false;  // blocked
  }
}
