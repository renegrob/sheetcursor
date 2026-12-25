// Real scans, with the real worker, Python and models. They need scanner/dist, and some a graphics chip.
import {expect, test as base, type Page} from "@playwright/test";
import {mkdtemp, readFile, rm, writeFile} from "node:fs/promises";
import {tmpdir} from "node:os";
import {join} from "node:path";
import {fileURLToPath} from "node:url";
import {build} from "vite";
import {writeServiceWorker} from "../../scripts/service-worker.ts";
import type {RawScan} from "../../src/scanner/protocol.ts";
import {serve} from "../server.ts";

type Entry = typeof import("./entry.ts");
declare global {
  interface Window { app: Entry; scanner: ReturnType<Entry["createScanner"]>; progress: [number, number][] }
}

const file = (path: string) => readFile(fileURLToPath(new URL(`../../../${path}`, import.meta.url)));
const picture = async (name: string) => (await file(`proof/web/images/${name}-scan.png`)).toString("base64");

const load = (page: Page, address: string) => page.evaluate(async address => {
  window.app = await import(address);
  window.scanner = window.app.createScanner();
}, `${address}entry.js`);

const test = base.extend<{server: Awaited<ReturnType<typeof serve>>}, {folder: string}>({
  folder: [async ({}, use) => {
    const folder = await mkdtemp(join(tmpdir(), "scan-"));
    await build({logLevel: "warn", build: {outDir: folder, emptyOutDir: true, rolldownOptions: {
      input: fileURLToPath(new URL("entry.ts", import.meta.url)), preserveEntrySignatures: "strict", output: {entryFileNames: "entry.js"}}}});
    await writeFile(join(folder, "index.html"), "<!doctype html><title>Scan</title>");
    await writeServiceWorker(folder);
    await use(folder);
    await rm(folder, {recursive: true});
  }, {scope: "worker"}],
  server: async ({folder}, use) => {
    const server = await serve(folder);
    await use(server);
    server.stop();
  },
  page: async ({page, server}, use) => {
    await page.goto(server.url);
    await page.evaluate(async () => {
      await navigator.serviceWorker.register("sw.js");
      await navigator.serviceWorker.ready;
    });
    await page.reload();  // now with the headers for threads
    await load(page, server.url);
    await use(page);
  },
});

test.use({launchOptions: {args: ["--use-angle=vulkan", "--enable-features=Vulkan"]}});  // gives headless Chrome on Linux the graphics chip

/** Starts the scanner and gives its last progress, or the kind of its error. */
const start = (page: Page, mode: "gpu" | "wasm") => page.evaluate(async mode => {
  let last: number[] = [];
  return window.scanner.start(mode, (...progress) => { last = progress; }).then(() => last, error => error.kind as string);
}, mode);

/** What the app reads from a scan of a sample page, and what it reads from homr's answer outside the browser. */
const scan = async (page: Page, name: string, stored: string) => page.evaluate(async ([picture, stored]) => {
  const raw = await window.scanner.scan(await (await fetch(`data:image/png;base64,${picture}`)).blob());
  window.app.pageOf(raw);
  const {xml, systems, heads, ...rest} = raw;
  return {read: window.app.music(xml), expected: window.app.music(stored), systems: systems.length, heads: heads.length, ...rest};
}, [await picture(name), (await file(stored)).toString()]);

test("pages are read as outside the browser, the second one offline and in a new worker", async ({page, server}) => {
  expect(await page.evaluate(() => crossOriginIsolated)).toBe(true);
  const [done, total] = await start(page, "wasm");
  expect(done).toBe(total);
  const first = await scan(page, "faehrmann", "proof/tests/stored/faehrmann-scan.musicxml");
  expect(first.read).toEqual(first.expected);
  expect(first).toMatchObject({width: 2279, height: 2816, systems: 4, timePrinted: [true, true]});
  expect(first.heads).toBeGreaterThan(250);
  expect(first.far).toEqual([]);
  expect(first.barLines.length).toBeGreaterThan(60);  // 22 on three staves
  expect(first.sure!.notes).toHaveLength(285);
  expect(first.sure!.notes).not.toContain(null);

  server.asked.length = 0;
  expect(await page.evaluate(() => window.app.downloadSize("wasm"))).toBe(0);
  await page.context().setOffline(true);
  expect(await start(page, "wasm")).toEqual([total, total, 0]);
  const second = await scan(page, "mayer", "app/tests/pages/mayer.musicxml");
  expect(second.read).toEqual(second.expected);
  expect(second.timePrinted).toEqual([false]);
  expect(server.asked.filter(name => name.startsWith("scanner/"))).toEqual([]);
});

// Drawn with Verovio: C6 to D8 above and A0 to B2 below, rising, falling and mixed.
test("notes that homr leaves out, far from the staff, come with their heights", async ({page}) => {
  await start(page, "gpu");
  const picture = (await file("app/tests/pages/far.png")).toString("base64");
  const {far, heads} = await page.evaluate(async picture => window.scanner.scan(await (await fetch(`data:image/png;base64,${picture}`)).blob()), picture);
  expect(heads.length + far!.length).toBeGreaterThan(90);  // of 96
  const at = (staff: number, x: number) => far!.find(head => head.staff === staff && Math.abs(head.x - x) < 5)?.height;
  // in the first line B6, C7, C1, D1; the marks begin between them
  expect([at(0, 699)! < 18.7, at(0, 775)! > 18.7, at(1, 370)! < -10.5, at(1, 447)! > -10.5]).toEqual([true, true, true, true]);
});

test("without the service worker a page is read on one thread, and without the licence texts too", async ({browser, server}) => {
  const page = await browser.newPage({serviceWorkers: "block"});
  await page.route("**/licenses/*", route => route.abort());
  await page.goto(server.url);
  await load(page, server.url);
  expect(await page.evaluate(() => crossOriginIsolated)).toBe(false);
  expect(await start(page, "wasm")).toHaveLength(3);
  const {read, expected} = await scan(page, "mendelssohn", "app/tests/pages/mendelssohn.musicxml");
  expect(read).toEqual(expected);
  await page.close();
});

test("a cut-off download is repeated without the files that are there", async ({page, server}) => {
  server.cut = "numbers_v1.onnx";
  expect(await start(page, "wasm")).toBe("download");
  const before = server.asked.splice(0).filter(name => name.startsWith("scanner/"));
  expect(before.some(name => name.endsWith(server.cut!))).toBe(true);
  expect(await page.evaluate(() => window.app.downloadSize("wasm"))).toBeGreaterThan(0);

  server.cut = null;
  expect(await start(page, "wasm")).toHaveLength(3);
  const again = server.asked.filter(name => name.startsWith("scanner/") && !name.includes("/licenses/") && before.includes(name));
  expect(again.map(name => name.split("/").at(-1))).toEqual(["numbers_v1.onnx"]);
  expect(server.asked.filter(name => /webgpu|asyncify/.test(name))).toEqual([]);
});

test("a photo that is stored turned is read as if it were stored upright", async ({page}) => {
  await start(page, "wasm");
  const [upright, turned] = await page.evaluate(async picture => {
    const image = await createImageBitmap(await (await fetch(`data:image/png;base64,${picture}`)).blob()), {width, height} = image;
    const scan = async (canvas: OffscreenCanvas, orientation: number) => {
      const jpeg = await canvas.convertToBlob({type: "image/jpeg", quality: 1});
      // Exif with the orientation as its only entry
      const exif = [0xff, 0xe1, 0, 34, ...new TextEncoder().encode("Exif\0\0MM"), 0, 42, 0, 0, 0, 8, 0, 1, 1, 0x12, 0, 3, 0, 0, 0, 1, 0, orientation, 0, 0, 0, 0, 0, 0];
      const raw = await window.scanner.scan(new Blob([jpeg.slice(0, 2), new Uint8Array(exif), jpeg.slice(2)], {type: "image/jpeg"}));
      return {...raw, music: window.app.music(raw.xml)};
    };
    const straight = new OffscreenCanvas(width, height), onItsSide = new OffscreenCanvas(height, width), context = onItsSide.getContext("2d")!;
    straight.getContext("2d")!.drawImage(image, 0, 0);
    context.translate(0, width);
    context.rotate(-Math.PI / 2);
    context.drawImage(image, 0, 0);
    return [await scan(straight, 1), await scan(onItsSide, 6)];
  }, await picture("faehrmann"));
  expect([turned.width, turned.height]).toEqual([2279, 2816]);
  expect(turned.music).toEqual(upright.music);
  // JPEG changes the pixels of the two a little differently
  const places = ({systems, heads, barLines}: RawScan) =>
    [...systems.flatMap(system => system.edge.flat()), ...heads.map(({x, y}) => [x, y]), ...barLines.map(({x, top}) => [x, top])];
  const found = places(turned), wanted = places(upright);
  expect(found.length).toBe(wanted.length);
  const away = found.map(([x, y]) => Math.min(...wanted.map(([a, b]) => Math.hypot(x - a, y - b))));
  expect(Math.max(...away)).toBeLessThan(5);
});

test("a picture without staves has no systems, and a large one is made smaller", async ({page}) => {
  await start(page, "wasm");
  const raw = await page.evaluate(async () => {
    const canvas = new OffscreenCanvas(3000, 4000);
    canvas.getContext("2d");
    return window.scanner.scan(await canvas.convertToBlob());
  });
  expect(raw).toEqual({xml: "", width: 2400, height: 3200, systems: [], timePrinted: [], heads: [], far: [], barLines: [], sure: null});
});

test("a graphics chip passes the trial, gets 2 pieces of a page at once, and reads the same", async ({page}) => {
  expect(await page.evaluate(() => window.app.gpuWorks())).toBe(true);
  await start(page, "gpu");
  const worker = page.workers().find(worker => /worker-/.test(worker.url()))!;
  await worker.evaluate(() => {
    const scope = self as unknown as {runModel(name: string, inputs: [string, string, unknown, number[]][]): unknown; asked: [string, number][]};
    const {runModel} = scope;
    scope.asked = [];
    scope.runModel = (name, inputs) => {
      scope.asked.push([name, inputs[0][3][0]]);
      return runModel(name, inputs);
    };
  });
  const {read, expected, timePrinted} = await scan(page, "mendelssohn", "app/tests/pages/mendelssohn.musicxml");
  expect(read).toEqual(expected);
  expect(timePrinted).toEqual([true]);
  const asked: [string, number][] = await worker.evaluate(() => (self as unknown as {asked: [string, number][]}).asked);
  expect(Math.max(...asked.filter(([name]) => name.startsWith("segnet")).map(([, batch]) => batch))).toBe(2);
  expect(asked.some(([name]) => name === "numbers_v1.onnx")).toBe(true);  // reads the digits of the time signature
});

test("a page is read without how sure homr was if those values are damaged or missing", async ({page}) => {
  await start(page, "gpu");
  const worker = page.workers().find(worker => /worker-/.test(worker.url()))!;
  await worker.evaluate(() => {
    const scope = self as unknown as {decodeStaff(context: Float32Array): Promise<(Int32Array | Float32Array | null)[]>};
    const {decodeStaff} = scope;
    let staff = 0;
    scope.decodeStaff = async context => {
      const [tokens, places, best, sure] = await decodeStaff(context);
      return [[tokens, places], [tokens, places, best, null], [tokens, places, null, sure], [tokens, places, best!.slice(5), sure]][staff++] ?? [tokens, places, best, sure];
    };
  });
  const {read, expected, sure} = await scan(page, "faehrmann", "proof/tests/stored/faehrmann-scan.musicxml");
  expect(read).toEqual(expected);
  expect(sure).toBeNull();
});

/** From now on this script runs in each new worker before its own. */
const beforeWorkers = (page: Page, before: string) => page.evaluate(before => {
  const Real = Worker;
  window.Worker = class extends Real {
    constructor(address: string | URL, options?: WorkerOptions) {
      const script = [`import ${JSON.stringify(`data:text/javascript,${encodeURIComponent(before)}`)};`, `import ${JSON.stringify(String(address))};`];
      super(URL.createObjectURL(new Blob(script, {type: "text/javascript"})), options);
    }
  };
}, before);

test("a graphics chip with wrong results fails the trial", async ({page}) => {
  await beforeWorkers(page, `const read = GPUBuffer.prototype.getMappedRange;
    GPUBuffer.prototype.getMappedRange = function (...range) {
      const bytes = read.apply(this, range);
      if (this.usage & GPUBufferUsage.MAP_READ) new Uint8Array(bytes).fill(0);
      return bytes;
    };`);
  expect(await page.evaluate(() => window.app.gpuWorks())).toBe(false);
});

test("without storage the trial downloads each file once", async ({page, server}) => {
  await beforeWorkers(page, `caches.open = () => Promise.reject(new DOMException("blocked", "SecurityError"));`);
  const shares = await page.evaluate(async () => {
    const shares: number[] = [];
    await window.app.gpuWorks((done, total) => shares.push(done / total));
    return shares;
  });
  expect(server.asked.filter(name => name.includes("segnet"))).toHaveLength(1);
  expect(Math.max(...shares)).toBe(1);
});

// Pyodide would only log these and never answer.
test("a start ends if Python's program can't be downloaded or started", async ({page, server}) => {
  server.cut = "pyodide.asm.wasm";
  expect(await start(page, "wasm")).toBe("download");
  server.cut = null;
  await beforeWorkers(page, `WebAssembly.instantiateStreaming = () => Promise.reject(new RangeError("WebAssembly.instantiate(): Out of memory"));`);
  expect(await start(page, "wasm")).toBe("memory");
});

test("a file that was damaged after it was kept fails one start only", async ({page, server}) => {
  await start(page, "wasm");
  await page.evaluate(async () => {
    const cache = await caches.open("sheetcursor-scanner"), request = (await cache.keys()).find(({url}) => url.endsWith("/bridge.py"))!;
    const bytes = new Uint8Array(await (await cache.match(request))!.arrayBuffer());
    await cache.put(request, new Response(bytes.fill(40)));  // "((("
  });
  expect(await start(page, "wasm")).toBe("failed");
  server.asked.length = 0;
  const [done, total] = await start(page, "wasm");
  expect(done).toBe(total);
  expect(server.asked.filter(name => name.endsWith("bridge.py"))).toHaveLength(1);
});
