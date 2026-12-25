// Reads the pages of the library one after the other in the background, in one tab at a time.
import {untrack} from "svelte";
import {SvelteMap} from "svelte/reactivity";
import {busy} from "../busy.ts";
import type {Library} from "../library/library.svelte.ts";
import type {Scan} from "../library/types.ts";
import {stayAwake} from "../player/awake.ts";
import {readPage} from "../score/read.ts";
import {channel, withLock} from "../tabs.ts";
import {browser, checkDevice, type Device, type Features} from "./device.ts";
import {pageOf} from "./layout.ts";
import {Loading} from "./loading.svelte.ts";
import {ScanError, type Mode, type Progress, type RawScan} from "./protocol.ts";
import {Remembered} from "./remembered.ts";
import {downloadSize, gpuWorks, homr, trialSize, version, type Scanner} from "./scanner.ts";

export const LOCK = "sheetcursor-scan";
const RENEW = 10;  // pages until the worker starts anew, to free its memory
const USUAL = {gpu: 45, wasm: 90};  // seconds for a page, before one was read here
const BIG = 20e6;  // bytes that a new version of the scanner may download without asking
const LATE = 60;  // seconds beyond the estimate, from which on that no longer holds
const TICK = 5000;  // milliseconds between two estimates of the time that is left

/** What the queue uses of the scanner and the device, for the tests to replace. `awake`: see stayAwake(). */
export interface Tools {
  remembered: Remembered;
  features: Features;
  gpuWorks: typeof gpuWorks;
  downloadSize: typeof downloadSize;
  trialSize: typeof trialSize;
  homr: string;  // its version
  awake: typeof stayAwake;
  lock?: string;  // the library, if it isn't the usual one
}
const usual = (): Tools => ({remembered: new Remembered(version), features: browser, gpuWorks, downloadSize, trialSize, homr, awake: stayAwake});

interface Next { page: string; piece: string; number: number; of: number }

export class Queue {
  #library: Library;
  #scanner: Scanner;
  #tools: Tools;
  #lock: string;
  /** Page ids; true if the page is to be read again, whatever became of it. */
  #wanted = new SvelteMap<string, boolean>();
  #left = $state.raw<ReadonlyMap<string, boolean>>(new Map());  // what was wanted when it paused
  #busy: Promise<void> | null = null;
  #stopping = false;
  #anyway = false;
  #noGpu = false;  // it failed in this visit
  #trial: AbortController | null = null;
  #others?: BroadcastChannel;  // hears when another tab begins to read
  #watching = false;

  #page = $state.raw<Next | null>(null);
  #mode = $state<Mode>("wasm");
  #since = $state<number | null>(null);  // when the page began, null while the scanner gets ready
  #now = $state(0);
  #active = $state<string | null>(null);  // the page that the scanner works for, to end that if it is deleted
  #ready = $state(false);  // the scanner
  #loading = new Loading();
  #question = $state.raw<Device | null>(null);
  #problem = $state<ScanError["kind"] | "storage" | null>(null);
  #pausedAt = $state<string | null>(null);
  #storageError = $state.raw<unknown>(null);
  #kept = $state(true);
  #crashed = $state(false);
  #slowed = $state(false);
  #elsewhere = $state(false);
  #screenMayGoOff = $state(false);

  /** The page that is read now, with its number in its piece, and the time for all that are still to be read. `long`: this one takes much longer than expected. */
  readonly running: (Next & {secondsLeft: number; long: boolean}) | null = $derived.by(() => {
    if (!this.#page) return null;
    const each = this.#usual(), spent = this.#since === null ? 0 : (this.#now - this.#since) / 1000;
    return {...this.#page, secondsLeft: Math.max(each - spent, 0) + Math.max(this.#wanted.size - 1, 0) * each, long: spent > each + LATE};
  });

  constructor(library: Library, scanner: Scanner, tools = usual()) {
    this.#library = library;
    this.#scanner = scanner;
    this.#tools = tools;
    this.#lock = tools.lock ? `${LOCK}-${tools.lock}` : LOCK;
    this.#others = channel(this.#lock);
    this.#slowed = tools.remembered.limit === "wasm";
  }

  /** The scanner isn't ready yet, so nobody knows how long it will take. */
  get preparing() { return this.#page !== null && !this.#ready; }
  /** What has arrived of the scanner, in bytes, while something is missing. */
  get download() { return this.preparing ? this.#loading.left : null; }
  /** To be answered with agree(), decline() or tryAnyway(): the size of the download, or why this device can't read. */
  get question() { return this.#question; }
  /** Why it paused, though no page is to blame. again() tries again. */
  get problem() { return [...this.#left.keys()].every(this.#isGone) ? null : this.#problem; }
  /** The page that it was at then. */
  get pausedAt() { return this.problem && this.#pausedAt; }
  get storageError() { return this.#storageError; }
  /** Whether the browser keeps what has arrived of the scanner. */
  get kept() { return this.#kept; }
  /** Reading was cut off when the app was last open. start() goes on. */
  get crashed() { return this.#crashed; }
  /** It reads without the GPU, because it was cut off twice with it. fullSpeed() ends that. */
  get slowed() { return this.#slowed; }
  /** Another tab reads. */
  get elsewhere() { return this.#elsewhere; }
  get screenMayGoOff() { return this.#screenMayGoOff; }

  stateOf(page: string): "reading" | "queued" | null {
    if (this.#page?.page === page) return "reading";
    return this.#page && this.#wanted.has(page) ? "queued" : null;
  }

  /** To be called when the app opens. It never starts to read by itself. */
  async open(): Promise<void> {
    if (this.#others) this.#others.onmessage = () => {
      if (this.#busy) return;  // it finds out by itself
      this.#elsewhere = true;
      this.#watch();
    };
    await withLock(this.#lock, {ifAvailable: true}, async mine => {
      if (mine) await this.#lookForCrash();
      else this.#elsewhere = true;
    });
    if (this.#elsewhere) this.#watch();
  }

  /** The pages of a new piece are read, unless it was said before that nothing is to be downloaded. */
  async added(piece: string): Promise<void> {
    if (this.#tools.remembered.choice === false) return;
    this.#want((await this.#library.pagesOf(piece)).filter(page => page.state === "waiting").map(page => page.id));
    if (!this.#crashed) await this.#begin();
  }

  /** Reads these pages, or all that wait. */
  async start(pages?: string[]): Promise<void> {
    const {remembered} = this.#tools;
    if (!pages && remembered.crash?.open) this.#want([remembered.crash.page], true);
    remembered.goOn();
    this.#crashed = false;
    this.#want(pages ?? await this.#library.waitingPages());
    await this.#begin();
  }

  /** After a problem: all that was to be read then. */
  async again(): Promise<void> {
    for (const [page, again] of this.#left) this.#want([page], again);
    await this.start([]);
  }

  /** Reads a page once more, whether that failed before or not. */
  async retry(page: string): Promise<void> {
    this.#want([page], true);
    await this.start([]);
  }

  /** What isn't read yet keeps waiting. */
  stop() {
    this.#wanted.clear();
    this.#page = null;
    if (!this.#busy) return;
    this.#stopping = true;
    this.#end();
  }

  async agree(): Promise<void> {
    this.#tools.remembered.choice = true;
    this.#question = null;
    await this.#run();
  }
  decline() {
    this.#tools.remembered.choice = false;
    this.#question = null;
    this.#wanted.clear();
  }
  fullSpeed() {
    this.#tools.remembered.limit = null;
    this.#slowed = false;
  }
  async tryAnyway(): Promise<void> {
    this.fullSpeed();
    this.#anyway = true;
    this.#question = null;
    await this.#begin();
  }

  #want(pages: string[], again = false) {
    for (const page of pages) this.#wanted.set(page, again || this.#wanted.get(page) === true);
  }

  #usual = () => this.#tools.remembered.secondsFor(this.#mode) ?? USUAL[this.#mode];

  /** Ends what the scanner does. */
  #end() {
    this.#trial?.abort();
    this.#scanner.stop();
  }

  #isGone = (page: string) => !this.#library.pieces.some(({pages}) => pages.includes(page));

  /** Asks first if there is something to decide. */
  async #begin() {
    if (this.#stopping) await this.#busy;
    if (this.#busy || !this.#wanted.size) return;  // it goes on with them
    const {remembered} = this.#tools, device = await this.#check(), agreed = remembered.choice === true;
    if (device.level === "practice" || !agreed || remembered.outdated && device.download > BIG) {
      this.#question = device;
      return;
    }
    if (remembered.outdated) remembered.choice = true;
    await this.#run();
  }

  async #check(): Promise<Device> {
    const {remembered, features, downloadSize, trialSize} = this.#tools;
    const device = await checkDevice(remembered, features, downloadSize, trialSize, this.#anyway);
    this.#kept = device.kept && !device.tight;
    return device;
  }

  #run(): Promise<void> {
    return this.#busy ??= (async () => {
      this.#problem = null;
      try {
        await withLock(this.#lock, {ifAvailable: true}, async mine => {
          this.#elsewhere = !mine;
          if (!mine) return;
          this.#others?.postMessage("reading");
          const end = busy();
          await this.#readAll().finally(end);
        });
      } finally {
        this.#busy = null;
        this.#stopping = false;
      }
      const more = this.#wanted.size > 0 && !this.#elsewhere && !this.#problem;  // asked for in the last moment
      if (this.#elsewhere) this.#watch();
      else if (more) await this.#run();
    })();
  }

  /** Waits until the other tab is done, or gone. */
  #watch() {
    if (this.#watching) return;
    this.#watching = true;
    void withLock(this.#lock, {}, () => this.#lookForCrash()).then(() => {
      this.#watching = this.#elsewhere = false;
      if (this.#wanted.size && !this.#crashed) void this.#begin();
    });
  }

  async #lookForCrash() {
    const {remembered} = this.#tools;
    this.#crashed = false;
    remembered.findCrash();
    this.#slowed = remembered.limit === "wasm";
    const {crash} = remembered;
    if (!crash?.open) return;
    const there = this.#library.pieces.some(piece => piece.pages.includes(crash.page));
    if (there || (await this.#library.waitingPages()).length) this.#crashed = true;
    else remembered.goOn();
  }

  async #readAll() {
    const letSleep = this.#tools.awake(on => { this.#screenMayGoOff = !on; }), leave = () => this.#tools.remembered.leave();
    const comeBack = ({persisted}: PageTransitionEvent) => { if (persisted) this.#tools.remembered.comeBack(); };
    const unwatch = $effect.root(() => {
      $effect(() => {
        if (!this.#active || !this.#isGone(this.#active)) return;
        this.#active = null;  // once is enough
        untrack(() => this.#end());
      });
    });
    addEventListener("pagehide", leave);
    addEventListener("pageshow", comeBack);
    this.#loading.reset();
    const clock = setInterval(() => { this.#now = performance.now(); }, TICK);
    try {
      let left = 0;  // pages until the worker is renewed
      for (let next; !this.#stopping && (next = await this.#next());) {
        this.#since = null;
        this.#page = next;
        this.#active = next.page;
        if (!left) {
          this.#ready = false;
          if (!await this.#prepare(next.page)) continue;
          // without a copy on the device all would have to be downloaded again
          left = await this.#tools.downloadSize(this.#mode) ? Infinity : RENEW;
          this.#ready = true;
        }
        const well = await this.#read(next.page);
        left = well && !this.#isGone(next.page) ? left - 1 : 0;
        this.#active = null;
      }
    } catch (error) {
      if (!this.#stopping) this.#pause(error);
    } finally {
      this.#tools.remembered.drop();
      clearInterval(clock);
      removeEventListener("pagehide", leave);
      removeEventListener("pageshow", comeBack);
      unwatch();
      this.#scanner.stop();
      this.#page = this.#active = null;
      this.#ready = false;
      this.#screenMayGoOff = false;
      letSleep();
    }
  }

  #pause(error: unknown) {
    console.error(error);
    this.#problem = error instanceof ScanError ? error.kind : "storage";
    this.#storageError = error;
    this.#pausedAt = this.#active ?? [...this.#wanted.keys()][0] ?? null;  // between two pages the next one
    this.#left = new Map(this.#wanted);
    this.#wanted.clear();
  }

  /** The first wanted page of the piece that was asked for first. Deleted ones are forgotten, and those read by another tab. */
  async #next(): Promise<Next | null> {
    for (const id of [...this.#wanted.keys()]) {
      const piece = this.#library.pieces.find(piece => piece.pages.includes(id));
      const at = piece?.pages.findIndex(page => this.#wanted.has(page)) ?? -1, page = piece?.pages[at];
      const record = piece && (await this.#library.pagesOf(piece.id)).find(({id}) => id === page);
      if (page && record && (this.#wanted.get(page) || record.state === "waiting")) return {page, piece: piece.id, number: at + 1, of: piece.pages.length};
      this.#wanted.delete(page && record ? page : id);
      return this.#next();
    }
    return null;
  }

  /** Loads the scanner, after a trial of the GPU if there was none yet. False: it is to be done again, as the GPU failed or the page is gone. */
  async #prepare(page: string): Promise<boolean> {
    const {remembered} = this.#tools;
    /** A tab that is closed while something downloads is no crash. */
    const begin = async (traffic?: number) => {
      const missing = await this.#tools.downloadSize(this.#mode), mode = this.#mode;
      this.#loading.begin(traffic ?? missing);
      if (!missing) remembered.begin({page, mode});
      return (done: number, total: number, loaded: number) => {
        if (this.#stopping) return;
        this.#loading.arrived(loaded);
        if (done >= total) remembered.begin({page, mode});
      };
    };
    const device = await this.#check();
    this.#mode = this.#noGpu ? "wasm" : device.mode;
    try {
      if (this.#mode === "gpu" && remembered.trial === null) {
        const progress = await begin(device.traffic);
        if (this.#stopping) return false;
        remembered.trial = await this.#tryGpu(progress);
        remembered.end();
        if (!remembered.trial) this.#mode = "wasm";
      }
      if (this.#stopping) return false;
      const progress = await begin();
      if (this.#stopping) return false;
      await this.#scanner.start(this.#mode, progress);
      return true;
    } catch (error) {
      if (this.#stopping) throw error;
      if (this.#isGone(page)) return false;
      if (isGpu(error) || this.#mode === "gpu" && isSilent(error)) this.#noGpu = true;
      if (!isGpu(error)) throw error;
      return false;
    }
  }

  async #tryGpu(progress: Progress): Promise<boolean> {
    this.#trial = new AbortController();
    try {
      return await this.#tools.gpuWorks(progress, this.#trial.signal);
    } catch (error) {
      // these say nothing about the GPU
      if (this.#trial.signal.aborted || isDownload(error) || isSilent(error)) throw error;
      console.warn("The GPU can't be used:", error);
      return false;
    } finally {
      this.#trial = null;
    }
  }

  /** False if the scanner has to start anew. The page is done then too, unless the GPU failed. */
  async #read(page: string): Promise<boolean> {
    const {remembered} = this.#tools, picture = await this.#library.picture(page).catch(() => null);
    if (!picture) {
      this.#wanted.delete(page);  // deleted just now
      return false;
    }
    remembered.begin({page, mode: this.#mode});
    this.#since = this.#now = performance.now();
    let raw: RawScan | null = null, reason = "failed";
    try {
      raw = await this.#scanner.scan(picture, 1000 * remembered.patience(this.#mode));
    } catch (error) {
      if (this.#stopping || isDownload(error)) throw error;
      if (isGpu(error)) {
        this.#noGpu = true;
        return false;
      }
      if (!this.#isGone(page)) console.error(error);
      if (error instanceof ScanError && error.kind === "memory") reason = "memory";
      if (isSilent(error)) {
        reason = "time";
        remembered.tookTooLong(this.#mode);
      }
    }
    remembered.end();
    if (this.#stopping) return false;
    if (raw?.systems.length) remembered.measured(this.#mode, (performance.now() - this.#since) / 1000);
    await this.#store(page, raw, reason);
    this.#wanted.delete(page);
    return raw !== null;
  }

  /** If the page was deleted meanwhile, nothing happens. */
  async #store(page: string, raw: RawScan | null, reason: string) {
    if (!raw) return this.#library.fail(page, "failed", reason);
    const scan: Scan = {homr: this.#tools.homr, raw, at: Date.now()};
    if (!raw.systems.length) return this.#library.fail(page, "empty");
    return isReadable(raw) ? this.#library.saveScan(page, scan) : this.#library.fail(page, "failed", "unreadable", scan);
  }
}

const isDownload = (error: unknown) => error instanceof ScanError && /download|outdated/.test(error.kind);
const isSilent = (error: unknown) => error instanceof ScanError && error.kind === "silent";
const isGpu = (error: unknown) => error instanceof ScanError && error.kind === "gpu";

/** Whether the practice screen can show it. */
function isReadable(raw: RawScan): boolean {
  try {
    const {xml, layout} = pageOf(raw);
    return readPage(xml, layout).bars.length > 0;
  } catch (error) {
    console.error(error);
    return false;
  }
}
