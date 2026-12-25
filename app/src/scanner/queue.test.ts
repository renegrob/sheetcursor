import {afterEach, beforeEach, expect, onTestFinished, test, vi} from "vitest";
import {isBusy} from "../busy.ts";
import {scans} from "../../tests/scans.ts";
import {Library} from "../library/library.svelte.ts";
import {troubleOf} from "../library/trouble.ts";
import {StorageError} from "../library/types.ts";
import {Settings} from "../settings/settings.svelte.ts";
import type {Features} from "./device.ts";
import {ScanError, type Mode, type Progress, type RawScan} from "./protocol.ts";
import {LOCK, Queue, type Tools} from "./queue.svelte.ts";
import {Remembered} from "./remembered.ts";
import type {Scanner} from "./scanner.ts";

const good = scans.mayer, blank: RawScan = {...good, xml: "", systems: [], heads: [], barLines: []};
const features: Features = {jspi: true, memory: 8, gpu: async () => true, free: async () => 5e9, keeps: async () => true};

/** Writes down what it is asked. A page is read once finish() or fail() is called, or at once with `answers`. */
class Stand implements Scanner {
  log: string[] = [];
  answers: (RawScan | ScanError)[] = [];
  refuses: ScanError | null = null;  // to start
  limits: number[] = [];
  #page: PromiseWithResolvers<RawScan> | null = null;
  #stopped = Promise.withResolvers<never>();
  hold: Promise<void> | null = null;  // before it is ready
  progress: Progress = () => {};
  async start(mode: Mode, progress: Progress) {
    this.log.push(`start ${mode}`);
    this.progress = progress;
    if (this.hold) await Promise.race([this.hold, this.#stopped.promise]);
    progress(1, 1, 0);
    if (this.refuses) throw this.refuses;
  }
  async scan(picture: Blob, limit: number) {
    this.limits.push(limit);
    this.log.push(await picture.text());
    const answer = this.answers.shift();
    if (answer instanceof ScanError) throw answer;
    if (answer) return answer;
    return (this.#page = Promise.withResolvers()).promise;
  }
  stop() {
    this.log.push("stop");
    this.#stopped.promise.catch(() => {});
    this.#stopped.reject(new ScanError("failed", "stopped"));
    this.#stopped = Promise.withResolvers();
    this.fail(new ScanError("failed", "stopped"));
  }
  get reading() { return this.#page !== null; }
  finish(raw = good) { this.#page!.resolve(raw); this.#page = null; }
  fail(error: ScanError) { this.#page?.reject(error); this.#page = null; }
}

let library: Library, scanner: Stand, remembered: Remembered, lock: string;
beforeEach(async () => {
  localStorage.clear();
  const name = lock = `test-${crypto.randomUUID()}`;
  onTestFinished(() => void indexedDB.deleteDatabase(name));
  library = new Library(new Settings({getItem: () => null, setItem: () => {}} as unknown as Storage), name, "/pieces/");
  await library.ready;
  scanner = new Stand();
  remembered = new Remembered("1");
  remembered.choice = true;
});
afterEach(() => { vi.restoreAllMocks(); });

const gpuWorks = vi.fn(async (_progress?: Progress, _signal?: AbortSignal) => true);
const queue = (more: Partial<Tools> = {}) => new Queue(library, scanner, {
  remembered, features, gpuWorks, downloadSize: async () => 0, trialSize: () => 0, homr: "h", awake: () => () => {}, lock, ...more});
/** A piece with pages of these names, which are also their pictures. */
const add = async (...names: string[]) => library.add("New", names.map(name => ({name, picture: new Blob([name]), thumbnail: new Blob([name])})));
const states = async (piece: string) => (await library.pagesOf(piece)).map(page => page.state);
const until = (condition: () => unknown) => vi.waitFor(() => { if (!condition()) throw new Error("not yet"); });

test("pages are read in the order of the piece, each one stored before the next begins", async () => {
  const id = await add("a", "b", "c"), [a, b, c] = await library.pagesOf(id), q = queue();
  await library.arrange(id, [c.id, a.id, b.id]);
  const done = q.added(id);
  await until(() => scanner.reading);
  expect(q.running).toMatchObject({page: c.id, number: 1, of: 3});
  expect([q.stateOf(c.id), q.stateOf(a.id)]).toEqual(["reading", "queued"]);
  scanner.finish();
  await until(() => scanner.reading);
  expect(await states(id)).toEqual(["ready", "waiting", "waiting"]);
  scanner.finish();
  await until(() => scanner.reading);
  scanner.finish();
  await done;
  expect(scanner.log).toEqual(["start gpu", "c", "a", "b", "stop"]);
  expect((await library.pagesOf(id))[0].scan).toMatchObject({homr: "h", raw: {xml: good.xml}});
  expect([q.running, q.stateOf(a.id)]).toEqual([null, null]);
});

test("the page isn't reloaded for threads while something is read, also if that ends with a problem", async () => {
  const id = await add("a"), q = queue();
  let done = q.added(id);
  await until(() => scanner.reading);
  expect(isBusy()).toBe(true);
  scanner.finish();
  await done;
  expect(isBusy()).toBe(false);

  scanner.refuses = new ScanError("download");
  done = q.added(await add("b"));
  await done;
  expect([q.problem, isBusy()]).toEqual(["download", false]);
});

test("the worker is renewed after 10 pages", async () => {
  const names = Array.from({length: 11}, (_, i) => String(i));
  scanner.answers = names.map(() => good);
  await queue().added(await add(...names));
  expect(scanner.log).toEqual(["start gpu", ...names.slice(0, 10), "start gpu", "10", "stop"]);
});

test("a page that fails says why and doesn't stop the others, which get a new worker", async () => {
  const id = await add("a", "b", "c", "d");
  scanner.answers = [new ScanError("memory"), {...good, xml: "<nonsense"}, blank, good];
  await queue().added(id);
  expect((await library.pagesOf(id)).map(({state, reason, scan, unusable}) => [state, reason, !!scan, unusable?.raw.xml])).toEqual([
    ["failed", "memory", false, undefined], ["failed", "unreadable", false, "<nonsense"], ["empty", undefined, false, undefined], ["ready", undefined, true, undefined]]);
  expect(scanner.log).toEqual(["start gpu", "a", "start gpu", "b", "c", "d", "stop"]);
});

test("a page that failed is read again when asked, and so is one with notes", async () => {
  const id = await add("a", "b"), [a, b] = await library.pagesOf(id), q = queue();
  scanner.answers = [new ScanError("failed"), good, good, scans.beyer];
  await q.added(id);
  await q.retry(a.id);
  await q.retry(b.id);
  const [first, second] = await library.pagesOf(id);
  expect([first.state, second.scan!.raw.xml === scans.beyer.xml, second.previous!.raw.xml === good.xml]).toEqual(["ready", true, true]);
});

test("when the GPU fails in the middle, the page is read without it, and the next ones too", async () => {
  const id = await add("a", "b");
  scanner.answers = [new ScanError("gpu"), good, good];
  await queue().added(id);
  expect(scanner.log).toEqual(["start gpu", "a", "start wasm", "a", "b", "stop"]);
  expect(await states(id)).toEqual(["ready", "ready"]);
});

test("the GPU is tried once per device, and not used if it fails", async () => {
  gpuWorks.mockClear().mockResolvedValueOnce(false);
  scanner.answers = [good, good];
  await queue().added(await add("a"));
  await queue().added(await add("b"));
  expect(gpuWorks).toHaveBeenCalledTimes(1);
  expect(scanner.log.filter(entry => entry.startsWith("start"))).toEqual(["start wasm", "start wasm"]);
});

test("stopping leaves the pages waiting, and they can be read later", async () => {
  const id = await add("a", "b"), q = queue(), done = q.added(id);
  await until(() => scanner.reading);
  q.stop();
  expect(q.running).toBeNull();
  scanner.answers = [good, good];
  const later = q.start();
  await Promise.all([done, later]);
  expect(await states(id)).toEqual(["ready", "ready"]);
  expect(remembered.crash).toBeNull();
});

test.each(["download", "outdated"] as const)("a failed download (%s) isn't the page's fault: the queue pauses until someone tries again", async kind => {
  const id = await add("a"), q = queue();
  scanner.refuses = new ScanError(kind);
  await q.added(id);
  expect([q.problem, await states(id), q.running]).toEqual([kind, ["waiting"], null]);
  scanner.refuses = null;
  scanner.answers = [good];
  await q.start();
  expect([q.problem, await states(id)]).toEqual([null, ["ready"]]);
});

test("if a page can't be stored, it waits and the queue pauses", async () => {
  const id = await add("a", "b"), q = queue();
  scanner.answers = [good];
  vi.spyOn(library, "saveScan").mockRejectedValue(Object.assign(new Error(), {name: "StorageError", kind: "full"}));
  await q.added(id);
  expect([q.problem, scanner.log]).toEqual(["storage", ["start gpu", "a", "stop"]]);
  expect(await states(id)).toEqual(["waiting", "waiting"]);
});

test("reading ends when its page is deleted, and a deleted one that waits is passed over", async () => {
  const id = await add("a", "b", "c"), [, , c] = await library.pagesOf(id), done = queue().added(id);
  await until(() => scanner.reading);
  scanner.answers = [good];
  await library.arrange(id, [c.id]);
  await done;
  expect(scanner.log).toEqual(["start gpu", "a", "stop", "start gpu", "c", "stop"]);
  expect(await states(id)).toEqual(["ready"]);
});

test("pages that are added meanwhile are read after the others", async () => {
  const q = queue(), done = q.added(await add("a"));
  await until(() => scanner.reading);
  await q.added(await add("b"));
  scanner.finish();
  await until(() => scanner.reading);
  scanner.finish();
  await done;
  expect(scanner.log).toEqual(["start gpu", "a", "b", "stop"]);
});

test("the time that is left comes from the device's level, and then from the pages read on it", async () => {
  vi.spyOn(performance, "now").mockImplementation(() => now);
  let now = 0;
  const q = queue(), done = q.added(await add("a", "b", "c"));
  await until(() => scanner.reading);
  expect(q.running!.secondsLeft).toBe(3 * 45);
  now += 20_000;
  scanner.finish();
  await until(() => scanner.reading);
  expect(q.running!.secondsLeft).toBe(2 * 20);
  now += 10_000;
  scanner.finish();
  await until(() => scanner.reading);
  expect(q.running!.secondsLeft).toBe(15);
  scanner.finish();
  await done;

  const slow = queue({features: {...features, gpu: async () => false}}), next = slow.added(await add("d"));
  await until(() => scanner.reading);
  expect(slow.running!.secondsLeft).toBe(90);
  scanner.finish();
  await next;
});

test("nothing is downloaded before the size is agreed to, and that is asked once until a new version needs much", async () => {
  remembered.choice = null;
  const id = await add("a"), q = queue({downloadSize: async () => 230e6});
  await q.added(id);
  expect([q.question, scanner.log]).toMatchObject([{level: "full", download: 230e6}, []]);
  scanner.answers = [good, good, good];
  await q.agree();
  expect([q.question, await states(id)]).toEqual([null, ["ready"]]);

  const newer = async (size: number) => {
    remembered = new Remembered(String(size));
    const q = queue({downloadSize: async () => size}), id = await add("b");
    await q.added(id);
    return [q.question !== null, await states(id)];
  };
  expect(await newer(19e6)).toEqual([false, ["ready"]]);
  expect(await newer(21e6)).toEqual([true, ["waiting"]]);
});

test("who practises without scanning isn't asked again after adding, only when they want pages read", async () => {
  remembered.choice = null;
  const q = queue();
  await q.added(await add("a"));
  q.decline();
  await q.added(await add("b"));
  expect(q.question).toBeNull();
  await q.start();
  expect(q.question).not.toBeNull();
  expect(scanner.log).toEqual([]);
});

test("where pages can't be read it tells why, and tries anyway if asked to", async () => {
  const id = await add("a"), q = queue({features: {...features, memory: 1}});
  await q.added(id);
  expect(q.question).toMatchObject({level: "practice", reason: "memory"});
  scanner.answers = [good];
  await q.tryAnyway();
  expect(await states(id)).toEqual(["ready"]);
});

test("after the app was closed in the middle it asks, also before pages that were added since", async () => {
  const id = await add("a");
  remembered.begin({page: (await library.pagesOf(id))[0].id, mode: "gpu"});
  const q = queue();
  await q.open();
  expect(q.crashed).toBe(true);
  const other = await add("b");
  await q.added(other);
  expect(scanner.log).toEqual([]);
  scanner.answers = [good, good];
  await q.start();
  expect([q.crashed, await states(id), await states(other)]).toEqual([false, ["ready"], ["ready"]]);
});

test("while another tab reads, its note is no crash, and pages added here follow when it is done", async () => {
  const id = await add("a"), other = Promise.withResolvers<void>(), q = queue();
  const held = new Promise<void>(taken => void navigator.locks.request(`${LOCK}-${lock}`, () => { taken(); return other.promise; }));
  await held;
  remembered.begin({page: "x", mode: "gpu"});
  await q.open();
  await q.added(id);
  expect([q.elsewhere, q.crashed, scanner.log]).toEqual([true, false, []]);
  remembered.end();
  scanner.answers = [good];
  other.resolve();
  await vi.waitFor(async () => expect(await states(id)).toEqual(["ready"]));
  expect(q.elsewhere).toBe(false);
});

test("where the browser forbids locks and messages between tabs, pages are read without them", async () => {
  vi.stubGlobal("BroadcastChannel", class { constructor() { throw new DOMException("", "SecurityError"); } });
  onTestFinished(() => void vi.unstubAllGlobals());
  vi.spyOn(navigator.locks, "request").mockRejectedValue(new DOMException("", "SecurityError"));
  const id = await add("a", "b"), q = queue();
  await q.open();
  scanner.answers = [good, good];
  await q.start([(await library.pagesOf(id))[0].id]);
  expect(await states(id)).toEqual(["ready", "waiting"]);
  await q.start();  // it isn't busy for good
  expect([q.elsewhere, await states(id)]).toEqual([false, ["ready", "ready"]]);
});

test("the screen is kept on until it is done, and it says if that doesn't work", async () => {
  const sleep = vi.fn(), awake = (answer = (_: boolean) => {}) => { answer(false); return sleep; };
  const q = queue({awake}), done = q.added(await add("a"));
  await until(() => scanner.reading);
  expect([q.screenMayGoOff, sleep.mock.calls.length]).toEqual([true, 0]);
  scanner.finish();
  await done;
  expect(sleep).toHaveBeenCalledTimes(1);
});

/** A trial of the GPU that answers only when it is ended. */
const silent = (_progress?: Progress, signal?: AbortSignal) => new Promise<boolean>((_, reject) =>
  signal!.addEventListener("abort", () => reject(new ScanError("failed", "stopped"))));

test("stopping ends the trial of the GPU, which can be done again", async () => {
  const id = await add("a"), q = queue();
  gpuWorks.mockClear().mockImplementationOnce(silent);
  const done = q.added(id);
  await until(() => gpuWorks.mock.calls.length);
  q.stop();
  await done;
  expect([q.running, q.problem, remembered.trial]).toEqual([null, null, null]);
  scanner.answers = [good];
  await q.start();
  expect([gpuWorks.mock.calls.length, await states(id)]).toEqual([2, ["ready"]]);
});

test("if nothing is heard of the trial, reading pauses, and does without the GPU at the next try", async () => {
  const id = await add("a"), q = queue();
  gpuWorks.mockClear().mockImplementationOnce(async progress => {
    progress!(1, 1, 0);
    throw new ScanError("silent");
  });
  await q.added(id);
  expect([q.problem, remembered.trial, await states(id)]).toEqual(["silent", null, ["waiting"]]);
  scanner.answers = [good];
  await q.start();
  expect(scanner.log).toEqual(["stop", "start wasm", "a", "stop"]);
});

test("a scan gets half an hour until one page was read, and then ten times what a page takes, at least 10 minutes", async () => {
  const minutes = () => scanner.limits.splice(0).map(limit => Math.round(limit / 60_000));
  scanner.answers = [blank, good, good];  // a page without music tells nothing about the time
  await queue().added(await add("a", "b", "c"));
  expect(minutes()).toEqual([30, 30, 10]);

  localStorage.removeItem("sheetcursor-scanner");
  remembered.choice = true;
  remembered.measured("gpu", 300);
  scanner.answers = [new ScanError("silent"), new ScanError("silent"), new ScanError("failed"), good, good];
  const id = await add("d", "e", "f", "g", "h");
  await queue().added(id);
  expect(minutes().slice(0, 4)).toEqual([50, 100, 120, 120]);  // doubled after each that took too long, up to 2 hours
  expect((await library.pagesOf(id)).map(page => page.reason)).toEqual(["time", "time", "failed", undefined, undefined]);
  expect(remembered.patience("gpu")).toBeLessThan(50 * 60);
  for (let i = 0; i < 5; i++) remembered.tookTooLong("gpu");
  expect(remembered.patience("gpu")).toBe(2 * 3600);
  remembered.measured("gpu", 100_000);  // slower than that by itself
  expect(remembered.patience("gpu")).toBeGreaterThan(2 * 3600);
});

test("it tells when a page takes much longer than expected", async () => {
  let now = 0;
  vi.spyOn(performance, "now").mockImplementation(() => now);
  vi.useFakeTimers({toFake: ["setInterval", "clearInterval"]});
  onTestFinished(() => void vi.useRealTimers());
  const q = queue(), done = q.added(await add("a"));
  await until(() => scanner.reading);
  now = 100_000;
  vi.advanceTimersByTime(5000);
  expect(q.running!.long).toBe(false);
  now = 110_000;
  vi.advanceTimersByTime(5000);
  expect(q.running!.long).toBe(true);
  scanner.finish();
  await done;
});

test("trying again after a problem reads the pages that were asked for, also those that don't wait", async () => {
  const id = await add("a", "b"), [a, b] = await library.pagesOf(id), q = queue();
  scanner.answers = [good, new ScanError("failed")];
  await q.added(id);
  for (const page of [a, b]) {
    scanner.refuses = new ScanError("download");
    await q.retry(page.id);
    expect([q.problem, q.pausedAt]).toEqual(["download", page.id]);
    scanner.refuses = null;
    scanner.answers = [scans.beyer];
    await q.again();
    expect([q.problem, q.pausedAt]).toEqual([null, null]);
  }
  expect((await library.pagesOf(id)).map(page => page.scan!.raw.xml === scans.beyer.xml)).toEqual([true, true]);
});

test("a problem between two pages isn't put down to the one that went well", async () => {
  const id = await add("a", "b"), [, b] = await library.pagesOf(id), q = queue(), {pagesOf} = library;
  vi.spyOn(library, "pagesOf").mockImplementation(async piece => {
    if (scanner.log.includes("a")) throw new StorageError("failed");
    return pagesOf.call(library, piece);
  });
  scanner.answers = [good];
  await q.added(id);
  expect([q.problem, q.pausedAt]).toEqual(["storage", b.id]);
});

test("a problem is forgotten when its page is deleted, and when something else is read", async () => {
  const id = await add("a"), q = queue();
  scanner.refuses = new ScanError("download");
  await q.added(id);
  await library.remove([id]);
  expect(q.problem).toBeNull();
  await q.added(await add("b"));
  expect(q.problem).toBe("download");
  scanner.refuses = null;
  scanner.answers = [good];
  await q.added(await add("c"));
  expect(q.problem).toBeNull();
});

test("the trial and the start count as one download, and there is no estimate before the scanner is ready", async () => {
  const gate = Promise.withResolvers<void>(), tried = Promise.withResolvers<boolean>();
  let missing = 200;
  gpuWorks.mockClear().mockImplementationOnce(() => tried.promise);
  scanner.hold = gate.promise;
  const q = queue({downloadSize: async () => missing}), done = q.added(await add("a"));
  await until(() => gpuWorks.mock.calls.length);
  expect([q.preparing, q.download]).toEqual([true, {done: 0, total: 200}]);
  gpuWorks.mock.calls[0][0]!(50, 60, 40);
  expect(q.download).toEqual({done: 40, total: 200});
  gpuWorks.mock.calls[0][0]!(60, 60, 50);
  missing = 150;
  tried.resolve(true);
  await until(() => scanner.log.includes("start gpu"));
  expect(q.download).toEqual({done: 50, total: 200});
  scanner.progress(180, 210, 120);
  expect(q.download).toEqual({done: 170, total: 200});
  missing = 0;
  scanner.progress(210, 210, 150);
  expect([q.preparing, q.download]).toEqual([true, null]);
  gate.resolve();
  await until(() => scanner.reading);
  expect(q.preparing).toBe(false);
  scanner.finish();
  await done;
});

test("where nothing is kept the total counts from the start what comes twice, and a problem doesn't promise otherwise", async () => {
  const tried = Promise.withResolvers<boolean>();
  gpuWorks.mockClear().mockImplementationOnce(() => tried.promise);
  scanner.refuses = new ScanError("download");
  const q = queue({features: {...features, keeps: async () => false}, downloadSize: async () => 200, trialSize: () => 60}), done = q.added(await add("a"));
  await until(() => gpuWorks.mock.calls.length);
  gpuWorks.mock.calls[0][0]!(60, 60, 60);
  expect(q.download).toEqual({done: 60, total: 260});
  tried.resolve(true);
  await done;
  expect(troubleOf(q).text).toBe("The download did not finish. Check the connection.");
  scanner.refuses = new ScanError("download");
  const other = queue();
  await other.added(await add("b"));
  expect(troubleOf(other).text).toContain("What has arrived is kept.");
  scanner.refuses = new ScanError("download");
  const tight = queue({features: {...features, free: async () => 1e6}, downloadSize: async () => 200e6});
  await tight.added(await add("c"));
  await tight.tryAnyway();
  expect(troubleOf(tight).text).toBe("The download did not finish. Check the connection.");
});

test("a scanner that can't be kept on the device is loaded again only after an error", async () => {
  const names = Array.from({length: 12}, (_, i) => String(i));
  scanner.answers = names.map((_, i) => i === 10 ? new ScanError("failed") : good);
  await queue({downloadSize: async () => 1e6}).added(await add(...names));
  expect(scanner.log.filter(entry => entry.startsWith("start"))).toHaveLength(2);
});

test("trying anyway goes back to full speed after crashes", async () => {
  remembered.limit = "off";
  const id = await add("a"), q = queue();
  await q.added(id);
  expect(q.question).toMatchObject({reason: "crashes"});
  scanner.answers = [good, good];
  await q.tryAnyway();
  expect([scanner.log[0], remembered.limit]).toEqual(["start gpu", null]);

  remembered.limit = "wasm";
  const other = queue();
  expect(other.slowed).toBe(true);
  other.fullSpeed();
  expect([other.slowed, remembered.limit]).toEqual([false, null]);
});

test("a piece that is deleted while the scanner gets ready ends that", async () => {
  const id = await add("a"), q = queue();
  scanner.hold = new Promise(() => {});
  const done = q.added(id);
  await until(() => scanner.log.length);
  await library.remove([id]);
  await done;
  expect([q.running, q.problem, scanner.log]).toEqual([null, null, ["start gpu", "stop", "stop"]]);
});

test("a tab that was open before notices that another one reads, and when it is done", async () => {
  const other = queue(), q = queue(), id = await add("a");
  await other.open();
  const done = q.added(id);
  await until(() => other.elsewhere);
  await until(() => scanner.reading);
  scanner.finish();
  await done;
  await until(() => !other.elsewhere);
  expect(other.crashed).toBe(false);
});

test("leaving the page while it reads is noted", async () => {
  const id = await add("a"), q = queue(), done = q.added(id);
  await until(() => scanner.reading);
  window.dispatchEvent(new PageTransitionEvent("pagehide"));
  const next = new Remembered("1");
  next.findCrash();
  expect(next.crash).toMatchObject({times: 0, open: true});

  remembered.begin({page: "x", mode: "gpu"});
  window.dispatchEvent(new PageTransitionEvent("pagehide", {persisted: true}));
  window.dispatchEvent(new PageTransitionEvent("pageshow", {persisted: true}));  // back again, so what follows counts
  next.findCrash();
  expect(next.crash).toMatchObject({page: "x", times: 1});
  scanner.finish();
  await done;
});
