// What reading has shown about this device, kept in the browser: whether the GPU works, how long a page takes, and crashes.
import type {Mode} from "./protocol.ts";

const KEY = "sheetcursor-scanner", NOTE = "sheetcursor-scanning";
const FIRST = 1800, TIMES = 10, LEAST = 600;  // seconds: what a page may take before one was read, later how many times the usual, and at least
const LONGEST = 7200;  // seconds, for tries that get more time
const MOST = 10;  // pages that count for the average, so that it follows a change of the device

/** There while a page is read or the GPU is tried. One that is left over means that the tab was closed or died. */
export interface CrashNote { page: string; mode: Mode; left?: boolean }  // left: the person closed or reloaded the page
/** `times` in a row in the same mode. `open`: nobody has decided yet whether to go on. */
type Crash = CrashNote & {times: number; open: boolean};

interface Saved {
  choice?: {agreed: boolean; version: string};
  speed?: Partial<Record<Mode, {seconds: number; pages: number}>>;
  slack?: Partial<Record<Mode, number>>;  // how many times longer than that, after pages that took too long
  // these count for one version of the scanner
  version?: string;
  trial?: boolean;
  limit?: "wasm" | "off";
  crash?: Crash;
}

export class Remembered {
  readonly #version: string;
  readonly #visit = new Map<string, string>();  // where the browser stores nothing

  constructor(version: string) { this.#version = version; }

  /** Whether the download was agreed to; null before anyone was asked. */
  get choice() { return this.#read().choice?.agreed ?? null; }
  set choice(agreed: boolean | null) { this.#write({choice: agreed === null ? undefined : {agreed, version: this.#version}}); }
  /** Whether that was for an older version of the scanner. */
  get outdated() { return this.#read().choice?.version !== this.#version; }

  /** Whether the GPU gave the right results; null before it was tried. */
  get trial() { return this.#own().trial ?? null; }
  set trial(trial: boolean | null) { this.#write({trial: trial ?? undefined}); }

  /** Set after crashes: wasm is without the GPU. */
  get limit() { return this.#own().limit ?? null; }
  set limit(limit: "wasm" | "off" | null) { this.#write({limit: limit ?? undefined}); }

  /** How long a page takes, if one was read in this mode. */
  secondsFor(mode: Mode): number | undefined { return this.#read().speed?.[mode]?.seconds; }
  measured(mode: Mode, seconds: number) {
    const {speed, slack} = this.#read(), {seconds: before, pages} = speed?.[mode] ?? {seconds: 0, pages: 0};
    this.#write({speed: {...speed, [mode]: {seconds: (before * pages + seconds) / (pages + 1), pages: Math.min(pages + 1, MOST - 1)}}, slack: {...slack, [mode]: 1}});
  }
  /** How many seconds a page may take. A slow device must be able to finish one. */
  patience(mode: Mode): number {
    const usual = this.secondsFor(mode), least = usual === undefined ? FIRST : Math.max(TIMES * usual, LEAST);
    return Math.max(least, Math.min(least * (this.#read().slack?.[mode] ?? 1), LONGEST));
  }
  /** A page took longer than that. */
  tookTooLong(mode: Mode) {
    const {slack} = this.#read();
    this.#write({slack: {...slack, [mode]: 2 * (slack?.[mode] ?? 1)}});
  }

  begin({page, mode}: CrashNote) { this.#put(NOTE, JSON.stringify({page, mode})); }
  /** The page was read or failed in the usual way. */
  end() {
    const {page} = this.#parse(NOTE), {crash} = this.#own();
    this.drop();
    if (crash?.page === page) this.#write({crash: undefined});
  }
  /** It was not finished, but nothing crashed. */
  drop() { this.#put(NOTE, null); }

  /** To be called when the page is closed or reloaded: that is no crash. */
  leave() { this.#mark(true); }
  /** The browser kept the closed page, and shows it again. */
  comeBack() { this.#mark(false); }
  #mark(left: boolean) {
    const note = this.#parse(NOTE);
    if (note.page) this.#put(NOTE, JSON.stringify({...note, left}));
  }

  get crash() { return this.#own().crash ?? null; }
  /** To be called only while no tab reads. A page that crashes twice in a row in the same mode moves it one mode down. */
  findCrash() {
    const {page, mode, left} = this.#parse(NOTE) as Partial<CrashNote>, {crash} = this.#own();
    this.drop();
    if (!page || !mode) return;
    const times = crash?.page === page && crash.mode === mode ? crash.times : 0, again = !left && times > 0;
    if (again) this.limit = mode === "gpu" ? "wasm" : "off";
    this.#write({crash: {page, mode, times: left ? times : again ? 0 : 1, open: true}});
  }
  goOn() {
    const {crash} = this.#own();
    if (crash?.open) this.#write({crash: {...crash, open: false}});
  }

  #read(): Saved { return this.#parse(KEY); }
  /** Without what was found out with another version. */
  #own(): Saved {
    const saved = this.#read();
    return saved.version === this.#version ? saved : {};
  }
  #write(values: Saved) {
    const {choice, speed, slack} = this.#read();
    this.#put(KEY, JSON.stringify({choice, speed, slack, ...this.#own(), ...values, version: this.#version}));
  }

  #parse(key: string): any {
    try {
      return JSON.parse(this.#visit.get(key) ?? localStorage.getItem(key) ?? "{}") ?? {};
    } catch {
      return {};  // blocked or damaged
    }
  }
  #put(key: string, value: string | null) {
    try {
      if (value === null) localStorage.removeItem(key);
      else localStorage.setItem(key, value);
      this.#visit.delete(key);
    } catch {
      this.#visit.set(key, value ?? "{}");
    }
  }
}
