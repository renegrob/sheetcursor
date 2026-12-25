import {beforeEach, expect, test, vi} from "vitest";
import {CACHE, bytesMissing, Files, keepLicences, neededBy, neededByTrial} from "./files.ts";

const NAMES = ["bridge.py", "licenses/homr.txt", "segnet.onnx", "ort/ort.wasm.min.mjs", "ort/ort-wasm-simd-threaded.mjs",
  "ort/ort-wasm-simd-threaded.wasm", "ort/ort.webgpu.min.mjs", "ort/ort-wasm-simd-threaded.asyncify.mjs", "ort/ort-wasm-simd-threaded.asyncify.wasm"];
const list = {base: "https://scanner.test/", total: 90, files: Object.fromEntries(NAMES.map(name => [name, {path: `0/${name}`, size: 10, sha256: "84d89877f0d4041efb6bf91a16f0248f2fd573e6af05c19f96bedb9f882f7882"}]))};  // of "0123456789"
const address = (name: string) => `https://scanner.test/0/${name}`;

let asked: string[], cut: string | null, damaged: number;  // damaged: how many of the next answers are
beforeEach(async () => {
  await caches.delete(CACHE);
  [asked, cut, damaged] = [[], null, 0];
  vi.stubGlobal("fetch", async (url: string) => {
    asked.push(url);
    if (damaged-- > 0) return new Response("012345678x");
    return new Response("0123456789".slice(0, url === cut ? 5 : 10));
  });
  return () => { vi.unstubAllGlobals(); vi.restoreAllMocks(); };
});

test("a device needs one build of ONNX Runtime and no licences", async () => {
  expect(neededBy("wasm", list)).toEqual(NAMES.filter(name => !/licenses|webgpu|asyncify/.test(name)));
  expect(neededBy("gpu", list)).toEqual(NAMES.filter(name => !/licenses|ort\.wasm|threaded\.(mjs|wasm)/.test(name)));
  expect(await bytesMissing("wasm", list)).toBe(50);
  expect(neededByTrial(list)).toEqual(NAMES.filter(name => /segnet|webgpu|asyncify/.test(name)));
});

test("the licences are kept too, and one that can't be loaded only waits for the next time", async () => {
  const two = {...list, files: {...list.files, "licenses/zlib.txt": {...list.files["licenses/homr.txt"], path: "0/licenses/zlib.txt"}}};
  cut = address("licenses/homr.txt");
  await keepLicences(two);
  expect((await (await caches.open(CACHE)).keys()).map(({url}) => url)).toEqual([address("licenses/zlib.txt")]);
  [asked, cut] = [[], null];
  await keepLicences(two);
  expect(asked).toEqual([address("licenses/homr.txt")]);
});

test("a cut-off download fails, and the next try asks only for what is missing", async () => {
  cut = address("segnet.onnx");
  const first = new Files(list, ["bridge.py", "segnet.onnx"], () => {});
  await first.bytes("bridge.py");
  await expect(first.bytes("segnet.onnx")).rejects.toThrow();
  expect(first.failed).toBe("download");
  expect(await bytesMissing("wasm", list)).toBe(40);

  [asked, cut] = [[], null];
  const progress: number[][] = [];
  const second = new Files(list, ["bridge.py", "segnet.onnx"], (...values) => progress.push(values));
  await second.bytes("bridge.py");
  await second.bytes("segnet.onnx");
  expect(asked).toEqual([address("segnet.onnx")]);
  expect([second.failed, progress.at(0), progress.at(-1)]).toEqual([null, [10, 20, 0], [20, 20, 10]]);
});

test("a file that is no longer there is told from a connection that fails", async () => {
  vi.stubGlobal("fetch", async () => new Response("", {status: 404}));
  const files = new Files(list, [], () => {});
  await expect(files.bytes("bridge.py")).rejects.toThrow("404");
  expect(files.failed).toBe("outdated");
});

test("files that are no longer listed are deleted, the others kept", async () => {
  const cache = await caches.open(CACHE);
  for (const name of ["old.onnx", "segnet.onnx"]) await cache.put(address(name), new Response("0123456789"));
  await new Files(list, [], () => {}).tidy();
  expect((await cache.keys()).map(request => request.url)).toEqual([address("segnet.onnx")]);
});

test("storage that is blocked or full costs only the copy", async () => {
  vi.spyOn(caches, "open").mockRejectedValue(new DOMException("blocked", "SecurityError"));
  const files = new Files(list, ["bridge.py"], () => {});
  await files.tidy();
  expect((await files.bytes("bridge.py")).byteLength).toBe(10);
  expect(await bytesMissing("wasm", list)).toBe(50);
});

test("storage that fails later costs only the copy", async () => {
  await new Files(list, [], () => {}).bytes("bridge.py");
  for (const method of ["keys", "match", "delete", "put"] as const) vi.spyOn(Cache.prototype, method).mockRejectedValue(new DOMException("disk", "UnknownError"));
  const files = new Files(list, ["bridge.py"], () => {});
  await files.tidy();
  expect((await files.bytes("bridge.py")).byteLength).toBe(10);
  expect([files.failed, await bytesMissing("wasm", list)]).toEqual([null, 50]);
});

const kept = async () => (await (await caches.open(CACHE)).match(address("bridge.py")))?.text();

test("a kept copy of the wrong size is replaced", async () => {
  await (await caches.open(CACHE)).put(address("bridge.py"), new Response("01234"));
  expect((await new Files(list, [], () => {}).bytes("bridge.py")).byteLength).toBe(10);
  expect([asked.length, await kept()]).toEqual([1, "0123456789"]);
});

test("a damaged download is repeated once, and never kept", async () => {
  damaged = 1;
  const progress: number[] = [], files = new Files(list, ["bridge.py"], done => progress.push(done));
  expect(new TextDecoder().decode(await files.bytes("bridge.py"))).toBe("0123456789");
  expect([asked.length, await kept(), files.failed, progress.at(-1)]).toEqual([2, "0123456789", null, 10]);

  await caches.delete(CACHE);
  [asked, damaged] = [[], 2];
  const second = new Files(list, ["bridge.py"], () => {});
  await expect(second.bytes("bridge.py")).rejects.toThrow("damaged");
  expect([asked.length, await kept(), second.failed]).toEqual([2, undefined, "download"]);
});

test("a lack of memory is no failed download", async () => {
  const huge = {...list, files: {"bridge.py": {...list.files["bridge.py"], size: 2 ** 53}}};
  const files = new Files(huge, [], () => {});
  await expect(files.bytes("bridge.py")).rejects.toThrow(RangeError);
  expect(files.failed).toBeNull();
});

test("the first failed download is told at once, also if nobody waits for that file", async () => {
  cut = address("segnet.onnx");
  const files = new Files(list, [], () => {});
  void files.bytes("segnet.onnx").catch(() => {});
  await expect(files.failure).rejects.toThrow("5 bytes instead of 10");
});

test("a copy of the wrong size counts as missing", async () => {
  await new Files(list, [], () => {}).bytes("bridge.py");
  expect(await bytesMissing("wasm", list)).toBe(40);
  await (await caches.open(CACHE)).put(address("bridge.py"), new Response("01234"));
  expect(await bytesMissing("wasm", list)).toBe(50);
});

test("copies that were damaged later are found at the start after a failed one", async () => {
  const cache = await caches.open(CACHE), addresses = async () => (await cache.keys()).map(request => request.url);
  await cache.put(address("bridge.py"), new Response("012345678x"));
  await cache.put(address("segnet.onnx"), new Response("0123456789"));
  await new Files(list, [], () => {}).tidy();  // checking them each time would take too long
  expect(await addresses()).toHaveLength(2);

  await new Files(list, [], () => {}).distrust();
  expect(await bytesMissing("wasm", list)).toBe(30);
  await new Files(list, [], () => {}).tidy();
  expect(await addresses()).toEqual([address("segnet.onnx")]);
});

test("the content is checked in browsers that can't write bytes as hexadecimal text", async () => {
  const {toHex} = Uint8Array.prototype;
  Reflect.deleteProperty(Uint8Array.prototype, "toHex");  // Chrome has it since version 140
  try {
    expect((await new Files(list, [], () => {}).bytes("bridge.py")).byteLength).toBe(10);
  } finally {
    Object.defineProperty(Uint8Array.prototype, "toHex", {value: toHex, configurable: true, writable: true});
  }
});

test("it tells whether a request is open, before the first bytes and after the last", async () => {
  const gate = Promise.withResolvers<Response>(), told: boolean[] = [];
  vi.stubGlobal("fetch", () => gate.promise);
  const files: Files = new Files(list, ["bridge.py", "segnet.onnx"], () => told.push(files.fetching)), bytes = files.bytes("bridge.py");
  await vi.waitFor(() => expect(told).toEqual([true]));
  gate.resolve(new Response("0123456789"));
  await bytes;
  expect(told.at(-1)).toBe(false);
  await files.bytes("bridge.py");  // kept
  expect(told.at(-1)).toBe(false);
});
