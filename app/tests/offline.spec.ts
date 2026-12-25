// The service worker: the app without internet, new versions, and the headers for threads.
import {expect, test as base, type Page} from "@playwright/test";
import {cp, mkdtemp, readdir, readFile, rename, rm, writeFile} from "node:fs/promises";
import {tmpdir} from "node:os";
import {join} from "node:path";
import {fileURLToPath} from "node:url";
import {writeServiceWorker} from "../scripts/service-worker.ts";
import {APP} from "./app.ts";
import {makePdf} from "./pdf.ts";
import {serve} from "./server.ts";

const OLD_PAGE = fileURLToPath(new URL("old-page", import.meta.url));  // sw.js and clean-up.js are the old ones, unchanged
const SCAN_TEST_WORKER = fileURLToPath(new URL("../../proof/web/sw.js", import.meta.url));
const NEXT = "SheetCursor, next version";

type Server = Awaited<ReturnType<typeof serve>>;
const test = base.extend<{server: Server; copy: (from: string) => Promise<string>}, {next: string}>({
  serviceWorkers: "allow",
  server: async ({}, use) => {
    const server = await serve(APP);
    await use(server);
    server.stop();
  },
  /** A folder of its own with the same files. */
  copy: async ({}, use) => {
    const folders: string[] = [];
    await use(async from => {
      const folder = await mkdtemp(join(tmpdir(), "site-"));
      folders.push(folder);
      await cp(from, folder, {recursive: true});
      return folder;
    });
    for (const folder of folders) await rm(folder, {recursive: true});
  },
  /** A later version of the app: another title, other addresses of the code and of its part for PDFs, another sounds.json. */
  next: [async ({}, use) => {
    const folder = await mkdtemp(join(tmpdir(), "next-"));
    await cp(APP, folder, {recursive: true});
    const scripts = await readdir(join(folder, "assets")), named = (start: string) => scripts.find(name => name.startsWith(start) && name.endsWith(".js"))!;
    const script = named("index-"), pdf = named("pdf-"), code = join(folder, "assets/index-next.js");
    const page = join(folder, "index.html"), sounds = join(folder, "sounds/sounds.json");
    await rename(join(folder, "assets", script), code);
    await rename(join(folder, "assets", pdf), join(folder, "assets/pdf-next.js"));
    await writeFile(code, (await readFile(code, "utf8")).replaceAll(pdf, "pdf-next.js"));
    await writeFile(page, (await readFile(page, "utf8")).replace("<title>SheetCursor", `<title>${NEXT}`).replace(script, "index-next.js"));
    await writeFile(sounds, `${await readFile(sounds, "utf8")} `);
    await writeServiceWorker(folder);
    await use(folder);
    await rm(folder, {recursive: true});
  }, {scope: "worker"}],
});

const h1 = (page: Page) => page.locator("h1");
const adding = (page: Page) => page.getByRole("dialog", {name: "Add sheet music", exact: true});
const add = (page: Page) => page.getByRole("button", {name: "Add sheet music", exact: true});
const cacheNames = (page: Page) => page.evaluate(async () => (await caches.keys()).sort());
const isolated = (page: Page) => page.evaluate(() => crossOriginIsolated);

/** Opens the app and waits until its service worker has all files. */
async function visit(page: Page, server: Server) {
  await page.goto(server.url);
  await expect(h1(page)).toBeVisible();
  await page.evaluate(async () => { await navigator.serviceWorker.ready; });
}
/** Waits until a new version is complete and waits for its turn. */
const nextWaits = (page: Page) =>
  expect.poll(() => page.evaluate(async () => !!(await navigator.serviceWorker.getRegistration())?.waiting), {timeout: 15_000}).toBe(true);
/** As Chrome does with idle ones. With Playwright attached it doesn't, and a new version waits for an idle old one. */
async function stopWorkers(page: Page) {
  const chrome = await page.context().newCDPSession(page);
  await chrome.send("ServiceWorker.enable");
  await chrome.send("ServiceWorker.stopAllWorkers");
}
/** From now on counts how often the page is loaded. */
function loads(page: Page) {
  const count = {n: 0};
  page.on("domcontentloaded", () => { count.n++; });
  return count;
}
/** Opens a PDF with two pages in the window for adding sheet music. */
async function addPdf(page: Page) {
  await add(page).click();
  await adding(page).locator("input[type=file]").first().setInputFiles({name: "two.pdf", mimeType: "application/pdf", buffer: Buffer.from(makePdf([{}, {}]))});
  await expect(adding(page).getByRole("listitem")).toHaveCount(2);
}
/** How many drafts of sheet music are stored. */
const drafts = (page: Page) => page.evaluate(() => new Promise<number>(done => {
  indexedDB.open("sheetcursor").onsuccess = ({target}) => {
    const db = (target as IDBOpenDBRequest).result, request = db.transaction("drafts").objectStore("drafts").count();
    request.onsuccess = () => { db.close(); done(request.result); };
  };
}));
/** Whether a scan worker of the built app has threads. */
async function workerIsolated(page: Page) {
  const script = (await readdir(join(APP, "assets"))).find(name => /^worker-.*\.js$/.test(name))!;
  const started = page.waitForEvent("worker");
  await page.evaluate(address => { new Worker(address, {type: "module"}); }, `assets/${script}`);
  return (await started).evaluate(() => crossOriginIsolated);
}

test("after one visit the app, its example, the sounds and PDFs work offline", async ({context, page, server}) => {
  await visit(page, server);
  await page.close();
  server.stop();

  const later = await context.newPage(), errors: string[] = [];
  later.on("pageerror", error => errors.push(error.message));
  await later.goto(`${server.url}#piece/fuer-elise`);
  await expect(later.locator(".band")).toBeVisible();
  const sounds = await later.evaluate(async () => {
    const list: {file: string}[] = await (await fetch("sounds/sounds.json")).json();
    return Promise.all([...list.map(({file}) => file), "woodblock.flac"].map(async file => (await fetch(`sounds/${file}`)).status));
  });
  expect(sounds.length).toBeGreaterThan(20);
  expect(new Set(sounds)).toEqual(new Set([200]));

  await later.goto(`${server.url}index.html?from=somewhere`);
  await addPdf(later);
  expect(errors).toEqual([]);
});

test("a guitar's sound is kept once a piece was opened with it, offline and in the next version, until that has it no more", async ({context, page, server, next, copy}) => {
  await visit(page, server);
  expect(server.asked.filter(path => path.includes("sounds/guitar"))).toEqual([]);
  await page.evaluate(() => localStorage.setItem("sheetcursor-settings", JSON.stringify({welcomed: true, pieces: {"fuer-elise": {instrument: "guitar"}}})));
  await page.reload();
  await page.goto(`${server.url}#piece/fuer-elise`);
  const kept = () => page.evaluate(async () => (await (await caches.open("sheetcursor-sounds")).keys()).length);
  await expect.poll(kept).toBe(13);

  const without = await copy(next);
  await rm(join(without, "sounds/guitar/clean/64.flac"));
  await writeServiceWorker(without);
  server.publish(without);
  await page.reload();
  await nextWaits(page);
  await stopWorkers(page);
  server.stop();
  await page.reload();
  await expect(page).toHaveTitle(NEXT);
  await expect.poll(kept).toBe(12);
  const heard = await page.evaluate(async () => (await fetch("sounds/guitar/clean/41.flac")).status);
  expect(heard).toBe(200);
  await context.close();
});

test("the first visit fetches the files side by side, though Chrome gives an installing worker only 3 at once, and none twice", async ({page, server}) => {
  server.delay = 30;
  await page.goto(server.url);
  await expect(h1(page)).toBeVisible();
  server.most = 0;
  await page.evaluate(async () => { await navigator.serviceWorker.ready; });
  expect(server.most).toBeGreaterThan(3);
  const tables = server.asked.filter(name => name.endsWith(".bcmap"));
  expect(tables.length).toBeGreaterThan(100);
  expect(new Set(tables).size).toBe(tables.length);
});

test("a first visit that was cut off goes on with the rest", async ({page, server}) => {
  server.maxAge = 0;
  server.cut = "sounds.json";
  await page.goto(server.url);
  const stored = () => page.evaluate(async () => {
    const [name] = await caches.keys();
    return name ? (await (await caches.open(name)).keys()).map(({url}) => url).filter(url => url.endsWith(".bcmap")) : [];
  });
  await expect.poll(async () => (await stored()).length).toBeGreaterThan(0);
  await expect.poll(() => page.evaluate(async () => !!await navigator.serviceWorker.getRegistration())).toBe(false);
  const before = await stored();
  server.cut = null;
  server.asked.length = 0;
  await visit(page, server);
  expect(before.filter(url => server.asked.includes(url.slice(server.url.length)))).toEqual([]);
});

test("a new version starts once no tab has the old one, and downloads only what changed", async ({context, page, server, next}) => {
  await visit(page, server);
  const other = await context.newPage();
  await other.goto(server.url);
  await expect(h1(other)).toBeVisible();
  const before = await cacheNames(page);
  server.publish(next);
  server.asked.length = 0;
  await page.reload();
  await nextWaits(page);
  expect([...new Set(server.asked)].filter(name => name !== "sw.js").sort()).toEqual(["assets/index-next.js", "assets/pdf-next.js", "index.html", "sounds/sounds.json"]);

  await page.reload();  // the other tab still has the old version
  await expect(page).toHaveTitle("SheetCursor");
  await other.close();
  await page.close();
  const later = await context.newPage(), count = loads(later);
  await later.goto(server.url);
  await expect(later).toHaveTitle(NEXT);
  await expect(h1(later)).toBeVisible();
  await expect.poll(async () => (await cacheNames(later)).length).toBe(1);
  expect(await cacheNames(later)).not.toEqual(before);
  expect(count.n).toBe(1);
});

test("a new version takes over when the only tab starts again, with one more reload and all its files", async ({page, server, next}) => {
  server.maxAge = 0;
  await visit(page, server);
  await page.goto(`${server.url}#piece/fuer-elise`);
  await page.reload();
  server.publish(next);
  await page.reload();
  await expect(page).toHaveTitle("SheetCursor");
  await nextWaits(page);
  await stopWorkers(page);
  server.stop();
  const count = loads(page);
  await page.reload();
  await expect(page).toHaveTitle(NEXT);
  await expect(page.locator(".band")).toBeVisible();
  expect(page.url()).toBe(`${server.url}#piece/fuer-elise`);
  expect(await page.evaluate(async () => (await (await fetch("sounds/sounds.json")).text()).endsWith(" "))).toBe(true);
  expect(count.n).toBe(2);
  await expect.poll(async () => (await cacheNames(page)).length).toBe(1);
});

test("a page that did not wait for the new version keeps its own files", async ({page, server, next, copy}) => {
  const late = await copy(next), worker = join(late, "sw.js");
  await writeFile(worker, `{ const real = skipWaiting.bind(self); self.skipWaiting = () => new Promise(done => setTimeout(done, 3000)).then(real); }
${await readFile(worker, "utf8")}`);
  await visit(page, server);
  await page.reload();
  server.publish(late);
  await page.reload();
  await nextWaits(page);
  const count = loads(page);
  await page.reload();
  await expect(h1(page)).toBeVisible();
  await expect.poll(() => page.evaluate(async () => !!(await navigator.serviceWorker.getRegistration())!.waiting), {timeout: 10_000}).toBe(false);
  await expect(page).toHaveTitle("SheetCursor");
  await addPdf(page);
  await adding(page).getByRole("button", {name: "Close this window"}).click();
  await page.getByRole("button", {name: "Discard", exact: true}).last().click();
  const sounds = page.waitForResponse(/sounds\.json/);
  await page.getByRole("link", {name: "Für Elise"}).click();
  await expect(page.locator(".band")).toBeVisible();
  await page.keyboard.press("ArrowRight");
  expect(await (await sounds).text()).toBe(await readFile(join(APP, "sounds/sounds.json"), "utf8"));
  expect(count.n).toBe(1);
});

test("a page whose version is replaced before its code runs is loaded again in the new one", async ({page, server, next, copy}) => {
  const old = await copy(APP), file = join(old, "index.html");
  // once told to, the new version becomes active between the page and its code
  await writeFile(file, (await readFile(file, "utf8")).replace(/<script type="module"[^>]*src="([^"]+)"[^>]*><\/script>/, (_, script) => `<script type="module">
    if (sessionStorage.getItem("replace")) {
      sessionStorage.removeItem("replace");
      const {waiting} = await navigator.serviceWorker.getRegistration();
      const changed = new Promise(done => navigator.serviceWorker.addEventListener("controllerchange", done));
      waiting.postMessage({kind: "take over", until: Infinity}, [new MessageChannel().port1]);
      await changed;
    }
    await import(${JSON.stringify(script)});</script>`));
  await writeServiceWorker(old);
  server.publish(old);
  await visit(page, server);
  await page.reload();
  server.publish(next);
  await page.reload();
  await nextWaits(page);
  await page.evaluate(() => sessionStorage.setItem("replace", "1"));
  await stopWorkers(page);
  server.stop();
  const count = loads(page);
  await page.reload();
  await expect(page).toHaveTitle(NEXT);
  await addPdf(page);
  expect(count.n).toBe(2);
});

test("a page that never matches the service worker is loaded again only once", async ({page, server, next}) => {
  await visit(page, server);
  await page.reload();
  await expect(h1(page)).toBeVisible();
  await page.evaluate(async () => {
    const cache = await caches.open((await caches.keys())[0]);
    await cache.delete(new URL("index.html", location.href));  // so the page comes from the site
  });
  server.publish(next);
  server.cut = "sounds.json";  // so the new version can't be installed
  const count = loads(page);
  await page.reload();
  await expect.poll(() => count.n).toBe(2);
  await expect(page).toHaveTitle(NEXT);
  await expect(h1(page)).toBeVisible();
  await page.waitForTimeout(2500);  // longer than it waits for an answer
  expect(count.n).toBe(2);
});

test("files that arrive while “Add sheet music” still gets ready leave nothing behind", async ({page, server}) => {
  await page.addInitScript(() => {
    const register = navigator.serviceWorker.register.bind(navigator.serviceWorker);
    navigator.serviceWorker.register = async (...from) => { await new Promise(done => setTimeout(done, 1500)); return register(...from); };
  });
  await page.goto(server.url);
  const count = loads(page);
  await add(page).click();
  await expect(adding(page)).toContainText("Getting ready…");
  await adding(page).locator("input[type=file]").first().setInputFiles(join(APP, "pieces/fuer-elise/page-1.jpg"));
  await expect.poll(() => count.n, {timeout: 10_000}).toBe(1);
  await expect(adding(page).getByRole("button", {name: "Choose pictures or PDF"})).toBeEnabled();
  await expect(adding(page).getByRole("listitem")).toHaveCount(0);
  expect(await drafts(page)).toBe(0);
});

test("while files of a new version are old or cut off the old version stays, and later only the rest is downloaded", async ({page, server, next, copy}) => {
  await visit(page, server);
  const mixed = await copy(next);
  await cp(join(APP, "sounds/sounds.json"), join(mixed, "sounds/sounds.json"));
  const refused = async (again: () => Promise<unknown>) => {
    server.asked.length = 0;
    await again();
    await expect(h1(page)).toBeVisible();
    await expect.poll(() => server.asked.includes("sounds/sounds.json")).toBe(true);
    await expect.poll(() => page.evaluate(async () => {
      const {installing, waiting} = (await navigator.serviceWorker.getRegistration())!;
      return !installing && !waiting;
    })).toBe(true);
    await expect(page).toHaveTitle("SheetCursor");
  };
  server.publish(mixed);
  await refused(() => page.reload());
  server.publish(next);
  server.cut = "sounds.json";
  await refused(() => page.reload());
  server.cut = null;
  server.asked.length = 0;
  await page.reload();
  await nextWaits(page);
  expect([...new Set(server.asked)].filter(name => name !== "sw.js")).toEqual(["sounds/sounds.json"]);
  await stopWorkers(page);
  await page.reload();
  await expect(page).toHaveTitle(NEXT);
});

test("“Add sheet music” reloads once and is open again, and then the page and the scan worker have threads", async ({page, server}) => {
  await visit(page, server);
  expect(await isolated(page)).toBe(false);
  const count = loads(page);
  await add(page).click();
  await expect.poll(() => count.n).toBe(1);
  await expect(adding(page)).toBeVisible();
  expect(await isolated(page)).toBe(true);
  expect(await workerIsolated(page)).toBe(true);

  await page.keyboard.press("Escape");
  await expect(adding(page)).toBeHidden();
  await add(page).click();
  await expect(adding(page).getByRole("button", {name: "Choose pictures or PDF"})).toBeEnabled();
  await page.keyboard.press("Escape");
  await page.reload();  // the window doesn't come back by itself
  await expect(h1(page)).toBeVisible();
  await expect(adding(page)).toBeHidden();
  expect(count.n).toBe(2);
});

test("there is no reload while an export is being written, and one later", async ({page, server}) => {
  await visit(page, server);
  await page.evaluate(() => {
    const written = Promise.withResolvers<void>();
    Object.assign(window, {finish: written.resolve, showSaveFilePicker: async () =>
      ({name: "x.zip", createWritable: async () => ({write: () => written.promise, close: async () => {}, abort: async () => {}})})});
  });
  const count = loads(page);
  await page.getByRole("button", {name: "Export everything"}).click();
  await page.getByRole("dialog", {name: "Export"}).getByRole("button", {name: "Save"}).click();
  await page.keyboard.press("Escape");
  await add(page).click();
  await expect(adding(page).getByRole("button", {name: "Choose pictures or PDF"})).toBeEnabled();
  expect(count.n).toBe(0);
  await page.evaluate(() => (window as unknown as {finish(): void}).finish());
  await expect(page.getByText("Saved as x.zip")).toBeAttached();
  await page.keyboard.press("Escape");
  await add(page).click();
  await expect.poll(() => count.n).toBe(1);
  await expect(adding(page)).toBeVisible();
});

test("who saves data stores the app only with “Add sheet music”", async ({page, server}) => {
  await page.addInitScript(() => { Object.defineProperty(navigator, "connection", {value: {saveData: true}}); });
  await page.goto(server.url);
  await expect(h1(page)).toBeVisible();
  await page.evaluate(() => new Promise(done => requestIdleCallback(() => setTimeout(done, 500))));
  await page.getByRole("button", {name: "Help", exact: true}).click();  // only asks
  await expect(page.getByRole("dialog", {name: "Help"})).toContainText("not stored on this device yet");
  await page.keyboard.press("Escape");
  expect(await cacheNames(page)).toEqual([]);
  await add(page).click();
  await expect.poll(() => page.evaluate(() => crossOriginIsolated).catch(() => false)).toBe(true);
});

test("a later visit has threads from the start", async ({context, page, server}) => {
  await visit(page, server);
  const later = await context.newPage();
  await later.goto(server.url);
  await expect(h1(later)).toBeVisible();
  expect(await isolated(later)).toBe(true);
});

test("pages from an earlier visit are opened without a reload", async ({context, page, server}) => {
  await visit(page, server);
  await page.evaluate(() => sessionStorage.setItem("sheetcursor-reloaded", "1"));
  await add(page).click();
  const picture = {name: "one.jpg", mimeType: "image/jpeg", buffer: await readFile(join(APP, "pieces/fuer-elise/page-1.jpg"))};
  await adding(page).locator("input[type=file]").first().setInputFiles(picture);
  await expect(adding(page).getByRole("listitem")).toContainText("Sharp");
  await expect.poll(() => drafts(page)).toBe(1);
  await page.close();

  const later = await context.newPage();
  await later.addInitScript(() => { Object.defineProperty(window, "crossOriginIsolated", {value: false}); });  // or no reload would be due
  await later.goto(server.url);
  const count = loads(later);
  await later.getByRole("button", {name: "Go on"}).click();
  await expect(adding(later).getByRole("listitem")).toHaveCount(1);
  expect(count.n).toBe(0);
});

test("without the service worker the app works on one thread and never reloads", async ({page, server}) => {
  server.cut = "sw.js";
  await page.goto(server.url);
  const count = loads(page);
  await add(page).click();
  await expect(adding(page).getByRole("button", {name: "Choose pictures or PDF"})).toBeEnabled();
  expect(await workerIsolated(page)).toBe(false);
  expect(count.n).toBe(0);
});

test("if one reload brings no threads there is no second one", async ({page, server, copy}) => {
  const folder = await copy(APP);
  await writeFile(join(folder, "sw.js"), "self.onactivate = event => event.waitUntil(clients.claim());");
  server.publish(folder);
  await visit(page, server);
  const count = loads(page);
  await add(page).click();
  await expect.poll(() => count.n).toBe(1);
  await expect(adding(page)).toBeVisible();
  await page.keyboard.press("Escape");
  await add(page).click();
  await expect(adding(page).getByRole("button", {name: "Choose pictures or PDF"})).toBeEnabled();
  expect(await isolated(page)).toBe(false);
  expect(count.n).toBe(1);
});

// The scan test page lived at the app's address before. Its service worker, or the one that part 1 of the app put there
// to remove it, can still be in a browser. Later that page was in scan-test/, with a worker of its own. That one stays until
// someone goes there again, see retired.spec.ts, but the app deletes the page's large files.
for (const [name, file] of [["the old test page's service worker", "sw.js"], ["part 1's clean-up worker", "clean-up.js"]]) {
  test(`a browser with ${name} gets the app, and what belongs to others stays`, async ({context, page, server, copy}) => {
    const old = await copy(OLD_PAGE), site = await copy(APP);
    await cp(join(OLD_PAGE, file), join(old, "sw.js"));
    for (const folder of [old, site]) {
      await cp(OLD_PAGE, join(folder, "scan-test"), {recursive: true});
      await cp(SCAN_TEST_WORKER, join(folder, "scan-test/sw.js"));
    }
    server.publish(old);
    await page.goto(server.url);
    await page.evaluate(async () => {
      await navigator.serviceWorker.ready;
      const {installing} = await navigator.serviceWorker.register("scan-test/sw.js");
      await new Promise<void>(done => { installing!.onstatechange = () => { if (installing!.state === "activated") done(); }; });
      await caches.open("another-project");
    });

    server.publish(site);
    await page.reload();
    await expect(page).toHaveTitle("SheetCursor");
    const ours = () => cacheNames(page).then(names => names.map(name => name.replace(/(sheetcursor-app-).*/, "$1")));
    await expect.poll(ours, {timeout: 20_000}).toEqual(["another-project", "sheetcursor-app-"]);
    const ready = () => page.evaluate(async () =>
      (await navigator.serviceWorker.getRegistrations()).filter(({active, installing}) => active && !installing).map(({scope}) => new URL(scope).pathname).sort());
    await expect.poll(ready).toEqual(["/sheetcursor/", "/sheetcursor/scan-test/"]);

    await page.close();
    const later = await context.newPage();
    await later.goto(server.url);
    await expect(h1(later)).toBeVisible();
    expect(await isolated(later)).toBe(true);
    const answered = await later.goto(`${server.url}scan-test/`);
    expect(await answered!.text()).toContain("scan test");
  });
}

test("while the old test page's service worker is still there and the app can't be stored, no start waits for its answer", async ({page, server}) => {
  server.publish(OLD_PAGE);
  await page.goto(server.url);
  await page.evaluate(async () => { await navigator.serviceWorker.ready; });
  server.publish(APP);
  server.cut = "sounds.json";
  await page.reload();
  await expect(h1(page)).toBeVisible();
  await expect.poll(() => server.asked.includes("sounds/sounds.json")).toBe(true);
  await page.clock.install();
  await page.clock.pauseAt(Date.now() + 60_000);  // whoever waits now waits for ever
  await page.reload();
  await expect(h1(page)).toBeVisible();
  expect(await page.evaluate(() => !!navigator.serviceWorker.controller)).toBe(true);
  expect((await cacheNames(page)).some(name => name.startsWith("sheetcursor-app-"))).toBe(true);
});

/** Puts files of the right size, but empty of content, where the scanner keeps its own: all it needs without a graphics chip or all but one. */
const keepScanner = (page: Page, all: boolean) => page.evaluate(async all => {
  const {files} = await (await fetch("scanner/files.json")).json() as {files: Record<string, {path: string; size: number}>};
  const needed = Object.entries(files).filter(([name]) => !/webgpu|asyncify/.test(name)).map(([, file]) => file);
  const cache = await caches.open("sheetcursor-scanner");
  for (const {path, size} of needed.slice(all ? 0 : 1)) await cache.put(`scanner/${path}`, new Response(new Uint8Array(size)));
}, all);

test("Help says what works offline, and reading pages only with all files of the scanner", async ({page, server}) => {
  test.skip(!(await fetch(`${server.url}scanner/files.json`)).ok, "scanner/dist is not built");
  const help = page.getByRole("dialog", {name: "Help"}), scanning = help.getByText("Reading pages works without internet too.");
  const look = async () => {
    await page.reload();
    await page.getByRole("button", {name: "Help", exact: true}).click();
    await help.getByText("Without internet", {exact: true}).click();
    await expect(help).toContainText("It works without internet");
  };
  await visit(page, server);
  await look();
  await expect(scanning).toHaveCount(0);
  await keepScanner(page, false);
  await look();
  await expect(scanning).toHaveCount(0);
  await keepScanner(page, true);
  await look();
  await expect(scanning).toBeVisible();
});

test("files that the browser has lost are stored again, and until then Help doesn't promise anything", async ({context, page, server}) => {
  await visit(page, server);
  await page.evaluate(async () => { for (const name of await caches.keys()) await caches.delete(name); });
  server.cut = "FoxitSerif.pfb";
  const help = (text: string) => expect(async () => {
    await page.reload();
    await page.getByRole("button", {name: "Help", exact: true}).click();
    await expect(page.getByRole("dialog", {name: "Help"})).toContainText(text, {timeout: 1000});
  }).toPass({timeout: 15_000});
  await help("not stored on this device yet");
  server.cut = null;
  await help("It works without internet");
  server.stop();
  const later = await context.newPage();
  await later.goto(server.url);
  await expect(h1(later)).toBeVisible();
});

test("the app can be installed, and opens in the library", async ({page, server}) => {
  await page.goto(server.url);
  const manifest = await page.evaluate(async () => {
    const {href} = document.querySelector<HTMLLinkElement>("link[rel=manifest]")!, {name, display, start_url, scope, icons} = await (await fetch(href)).json();
    const sizes = await Promise.all((icons as {src: string; type: string; sizes: string; purpose?: string}[]).map(async ({src, type, sizes, purpose = "any"}) => {
      const {width, height} = await createImageBitmap(await (await fetch(new URL(src, href))).blob()).catch(() => ({width: 0, height: 0}));
      return type === "image/png" ? [purpose, sizes === `${width}x${height}` ? width : 0] : [purpose, type];
    }));
    return {name, display, start: new URL(start_url, href).href, scope: new URL(scope, href).href, sizes};
  });
  expect(manifest).toEqual({name: "SheetCursor", display: "standalone", start: server.url, scope: server.url,
    sizes: expect.arrayContaining([["any", 192], ["any", 512], ["maskable", 512]])});
});
