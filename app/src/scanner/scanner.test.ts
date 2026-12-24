// What the app is told, with a stand-in for the worker. tests/scan has the real one.
import {beforeEach, expect, onTestFinished, test, vi} from "vitest";
import type {Answer, RawScan, Request} from "./protocol.ts";
import {createScanner, gpuWorks} from "./scanner.ts";

class Stand {
  static all: Stand[] = [];
  onmessage: (event: {data: Answer}) => void = () => {};
  onerror: (event: {message?: string}) => void = () => {};
  asked: Request[] = [];
  ended = false;
  constructor() { Stand.all.push(this); }
  postMessage(request: Request) { this.asked.push(request); }
  terminate() { this.ended = true; }
  answer(data: Answer) { if (!this.ended) this.onmessage({data}); }
}
beforeEach(() => {
  Stand.all = [];
  vi.stubGlobal("Worker", Stand);
  return () => vi.unstubAllGlobals();
});

const picture = new Blob(["picture"]), raw = {xml: "<score-partwise/>"} as RawScan;

/** A scanner that is ready, and its worker. */
async function ready() {
  const scanner = createScanner(), started = scanner.start("gpu", () => {}), worker = Stand.all.at(-1)!;
  worker.answer({kind: "done"});
  await started;
  return {scanner, worker};
}

test("start tells its progress, and scan gives what homr found", async () => {
  const scanner = createScanner(), progress = vi.fn(), started = scanner.start("wasm", progress), [worker] = Stand.all;
  worker.answer({kind: "progress", done: 2, total: 3, loaded: 1, fetching: true});
  worker.answer({kind: "done"});
  await started;
  expect(progress.mock.calls).toEqual([[2, 3, 1]]);
  const scanned = scanner.scan(picture);
  worker.answer({kind: "done", result: raw});
  expect(await scanned).toBe(raw);
  expect(worker.asked).toMatchObject([{kind: "start", mode: "wasm"}, {kind: "scan", picture}]);
});

test("stop ends the worker and what it was doing", async () => {
  const {scanner, worker} = await ready(), scanned = scanner.scan(picture);
  scanner.stop();
  await expect(scanned).rejects.toMatchObject({name: "ScanError", kind: "failed"});
  expect(worker.ended).toBe(true);
  await expect(scanner.scan(picture)).rejects.toMatchObject({kind: "failed"});
});

test("a GPU that is lost ends the worker, also between two pages", async () => {
  const {scanner, worker} = await ready(), scanned = scanner.scan(picture);
  worker.answer({kind: "failed", error: "gpu", detail: "lost"});
  await expect(scanned).rejects.toMatchObject({kind: "gpu"});
  expect(worker.ended).toBe(true);
  await expect(scanner.scan(picture)).rejects.toMatchObject({kind: "gpu"});

  const second = await ready();
  second.worker.answer({kind: "failed", error: "gpu", detail: "lost"});
  await expect(second.scanner.scan(picture)).rejects.toMatchObject({kind: "gpu"});
});

test("a scan can fail for lack of memory", async () => {
  const {scanner, worker} = await ready(), scanned = scanner.scan(picture);
  worker.answer({kind: "failed", error: "memory", detail: "out of memory"});
  await expect(scanned).rejects.toMatchObject({kind: "memory"});
});

const gone = async () => new Response("", {status: 404}), offline = async () => { throw new TypeError("offline"); };
test.each<[string, string | undefined, () => Promise<Response>, string]>([
  ["a script that can't be reached", undefined, offline, "download"],
  ["a script of an older version of the app, which is gone", undefined, gone, "outdated"],
  ["an error nobody caught", "oops", gone, "failed"],
])("%s", async (_, message, answer, kind) => {
  vi.stubGlobal("fetch", answer);
  const started = createScanner().start("wasm", () => {}), [worker] = Stand.all;
  worker.onerror({message});
  await expect(started).rejects.toMatchObject({kind});
  expect(worker.ended).toBe(true);
});

test("a start that fails ends the worker, which would go on downloading", async () => {
  const scanner = createScanner(), progress = vi.fn(), started = scanner.start("wasm", progress), [worker] = Stand.all;
  worker.answer({kind: "failed", error: "download", detail: "404"});
  await expect(started).rejects.toMatchObject({kind: "download"});
  expect(worker.ended).toBe(true);
  worker.answer({kind: "progress", done: 2, total: 2, loaded: 2, fetching: false});
  expect(progress).not.toHaveBeenCalled();
  await expect(scanner.scan(picture)).rejects.toMatchObject({kind: "failed"});
});

test("the trial's worker always ends", async () => {
  const works = gpuWorks(), [first] = Stand.all;
  first.answer({kind: "done", result: true});
  expect(await works).toBe(true);
  const fails = gpuWorks(), second = Stand.all[1];
  second.answer({kind: "failed", error: "download", detail: "404"});
  await expect(fails).rejects.toMatchObject({kind: "download"});
  expect([first.ended, second.ended]).toEqual([true, true]);
});

test("the trial can be ended", async () => {
  const stop = new AbortController(), works = gpuWorks(() => {}, stop.signal), [worker] = Stand.all;
  stop.abort();
  await expect(works).rejects.toMatchObject({kind: "failed"});
  expect(worker.ended).toBe(true);
});

test("a worker that is silent for 2 minutes is given up, because of the connection if it waits for a file, and a scan after the time it was given", async () => {
  vi.useFakeTimers();
  onTestFinished(() => void vi.useRealTimers());
  const ends = [vi.fn(), vi.fn(), vi.fn()], minutes = (n: number) => vi.advanceTimersByTimeAsync(n * 60_000);
  gpuWorks().catch(ends[0]);
  const scanner = createScanner();
  scanner.start("wasm", () => {}).catch(ends[1]);
  await minutes(1.5);
  Stand.all[1].answer({kind: "progress", done: 1, total: 2, loaded: 1, fetching: true});
  await minutes(1);
  expect(ends.map(end => end.mock.calls.length)).toEqual([1, 0, 0]);
  await minutes(1.5);
  expect(ends[1]).toHaveBeenCalledWith(expect.objectContaining({kind: "download"}));
  const loaded = createScanner().start("wasm", () => {}).catch(error => error);
  Stand.all[2].answer({kind: "progress", done: 1, total: 2, loaded: 0, fetching: false});  // it opens a model, the next one comes later
  await minutes(2.5);
  expect(await loaded).toMatchObject({kind: "silent"});

  const {scanner: other, worker} = await ready();
  other.scan(picture, 6 * 60_000).catch(ends[2]);
  await minutes(5.4);
  expect(ends[2]).not.toHaveBeenCalled();
  await minutes(1);
  expect(ends[2]).toHaveBeenCalledWith(expect.objectContaining({kind: "silent"}));
  expect(worker.ended).toBe(true);
});
