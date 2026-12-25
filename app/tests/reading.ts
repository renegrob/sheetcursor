// A stand-in for the scan worker. A page is read when the test says so, with what the real one once found.
import type {Page} from "@playwright/test";
import {readFile} from "node:fs/promises";
import {fileURLToPath} from "node:url";
import {addPieces, expect} from "./app.ts";

const file = (path: string) => readFile(fileURLToPath(new URL(path, import.meta.url)));
export type Sheet = "beyer" | "mayer" | "mendelssohn";

/** For all pages that are opened from now on. */
export const standIn = (page: Page) => page.addInitScript(() => {
  const Real = Worker, scope = window as unknown as {pages: ((answer: object) => void)[]; trouble?: string; load?: (loaded: number, total: number) => void};
  scope.pages = [];
  class Stand {
    onmessage?: (event: {data: object}) => void;
    #ended = false;
    terminate() { this.#ended = true; scope.pages = []; }
    postMessage({kind}: {kind: string}) {
      const answer = (data: object) => setTimeout(() => { if (!this.#ended) this.onmessage?.({data}); });
      if (kind === "scan") scope.pages.push(answer);
      else if (scope.trouble === "loads") scope.load = (loaded, total) => answer({kind: "progress", done: loaded, total, loaded, fetching: true});
      else if (scope.trouble) answer({kind: "failed", error: scope.trouble, detail: "made up"});
      else {
        answer({kind: "progress", done: 1, total: 1, loaded: 0, fetching: false});
        answer({kind: "done", result: true});
      }
    }
  }
  window.Worker = new Proxy(Real, {construct: (_, [address, options]) => /\/worker-/.test(String(address)) ? new Stand() : new Real(address, options)}) as typeof Worker;
});

export async function rawScan(name: Sheet) {
  return {...JSON.parse((await file(`pages/${name}.scan.json`)).toString()), xml: (await file(`pages/${name}.musicxml`)).toString()};
}
export const pictureOf = async (name: Sheet) => ({name: `${name}.png`, mimeType: "image/png", buffer: await file(`../../proof/web/images/${name}-scan.png`)});

/** Stores a page of addPieces() as if it was read, with what homr found. */
export async function storeScan(page: Page, id: string, raw: object, more: object = {}) {
  await page.evaluate(([id, raw, more]) => new Promise<void>(done => {
    indexedDB.open("sheetcursor").onsuccess = event => {
      const db = (event.target as IDBOpenDBRequest).result, transaction = db.transaction("pages", "readwrite"), pages = transaction.objectStore("pages");
      pages.get(id).onsuccess = ({target}) => pages.put({...(target as IDBRequest).result, example: undefined, scan: {homr: "1", at: Date.now(), raw}, ...more});
      transaction.oncomplete = () => { db.close(); done(); };
    };
  }), [id, raw, more] as const);
  await page.reload();
}

/** A page with two places to check: a bar that doesn't add up, and in its first line a very low note. */
export async function doubtfulScan() {
  const raw = await rawScan("beyer"), low = raw.heads.find(({staff}: {staff: number}) => staff === 1);
  return {...raw, far: [{...low, y: low.y + 60, height: -11}]};
}

/** Waits until a page is being read, and ends that with this answer. */
async function answer(page: Page, data: object) {
  await expect.poll(() => page.evaluate(() => (window as any).pages.length)).toBe(1);
  await page.evaluate(data => (window as any).pages.shift()(data), data);
}
export const finish = (page: Page, raw: object) => answer(page, {kind: "done", result: raw});
export const fail = (page: Page, error: string) => answer(page, {kind: "failed", error, detail: "made up"});

/** Adds a piece with these pages in the window for adding sheet music. */
export async function addSheets(page: Page, title: string, ...sheets: Sheet[]) {
  await page.getByRole("button", {name: "Add sheet music"}).click();
  const chooser = page.waitForEvent("filechooser");
  await page.getByRole("button", {name: "Choose pictures or PDF"}).click();
  await (await chooser).setFiles(await Promise.all(sheets.map(async (sheet, i) => ({...await pictureOf(sheet), name: `${i + 1}.png`}))));
  const add = page.getByRole("button", {name: "Add to library"});
  await expect(add).toBeEnabled();
  await page.getByRole("textbox", {name: "Name"}).fill(title);
  await add.click();
}

export const agree = (page: Page) => page.getByRole("dialog", {name: "Read the notes of your sheets?"}).getByRole("button", {name: "Start"}).click();
export const reading = (page: Page) => page.getByRole("region", {name: "Reading sheet music"});

/** A piece with a made-up page: notes with two lines of tablature below them, and one in its second system. */
export async function addTabPiece(page: Page) {
  await page.goto("./");
  await addPieces(page, {title: "Riff", pages: [false]});
  await page.evaluate(async base64 => {
    const picture = await (await fetch(`data:image/png;base64,${base64}`)).blob();
    await new Promise<void>(done => {
      indexedDB.open("sheetcursor").onsuccess = event => {
        const db = (event.target as IDBOpenDBRequest).result, transaction = db.transaction("pictures", "readwrite");
        transaction.objectStore("pictures").put({page: "Riff 1", picture, thumbnail: picture});
        transaction.oncomplete = () => { db.close(); done(); };
      };
    });
  }, (await file("pages/tab.png")).toString("base64"));
  await storeScan(page, "Riff 1", JSON.parse((await file("pages/tab.scan.json")).toString()));
  await page.goto("./#piece/Riff");
}
