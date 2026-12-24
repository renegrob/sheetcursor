// The built app, served as on the web, for tests that use it. `page.goto("./")` opens its library.
import {expect, test as base, type Page} from "@playwright/test";
import {fileURLToPath} from "node:url";
import {serve} from "./server.ts";

export {expect} from "@playwright/test";

export const APP = fileURLToPath(new URL("../dist", import.meta.url));

export const test = base.extend<{}, {address: string}>({
  address: [async ({}, use) => {
    const server = await serve(APP);
    await use(server.url);
    server.stop();
  }, {scope: "worker"}],
  baseURL: ({address}, use) => use(address),
});

const file = (path: string) => fileURLToPath(new URL(path, import.meta.url));

/** From now on the example is a page with a voice, and without pedal marks. */
export async function useVoicePage(page: Page) {
  const example = "**/pieces/fuer-elise/page-1";
  await page.route(`${example}.jpg`, route => route.fulfill({path: file("../../proof/web/images/faehrmann-scan.png")}));
  await page.route(`${example}.layout.json`, route => route.fulfill({path: file("pages/faehrmann.layout.json")}));
  await page.route(`${example}.musicxml`, route => route.fulfill({path: file("../../proof/tests/stored/faehrmann-scan.musicxml")}));
}

/** Opens the example in the practice screen, anew if it is shown already. */
export async function openExample(page: Page) {
  await page.goto("./", {waitUntil: "domcontentloaded"});  // from one #piece to the same one the browser would load nothing
  await page.goto("./#piece/fuer-elise", {waitUntil: "domcontentloaded"});
  await expect(page.locator(".band")).toBeVisible();  // keys do nothing before
}

/** From now on the app finds the stored pictures at this address of the server, where a test can hold them back. */
export async function usePictureAddress(page: Page, address: string) {
  await page.addInitScript(address => { URL.createObjectURL = () => address; }, address);
}

export interface MadeUp { title: string; tags?: string[]; pages?: boolean[] }  // for each page, whether it is checked

/** Stores pieces with copies of the example's page, as another tab would. The id is the title, and pages are "title 1" and so on. */
export async function addPieces(page: Page, ...pieces: MadeUp[]) {
  await expect(page.getByRole("link", {name: "Für Elise"})).toBeVisible();
  await page.evaluate(async pieces => {
    const answer = <T>(request: IDBRequest<T>) => new Promise<T>((done, failed) => {
      request.onsuccess = () => done(request.result);
      request.onerror = () => failed(request.error);
    });
    const db = await answer(indexedDB.open("sheetcursor"));
    const transaction = db.transaction(["pieces", "pages", "pictures"], "readwrite");
    const [store, sheets, pictures] = ["pieces", "pages", "pictures"].map(name => transaction.objectStore(name));
    const elise = await answer(store.get("fuer-elise")), id = elise.pages[0];
    const sheet = await answer(sheets.get(id)), picture = await answer(pictures.get(id));
    for (const {title, tags = [], pages = [true]} of pieces) {
      const ids = pages.map((_, i) => `${title} ${i + 1}`), {composer, ...about} = elise;
      store.put({...about, id: title, title, tags, pages: ids});
      pages.forEach((checked, i) => {
        sheets.put({...sheet, id: ids[i], piece: title, name: `${i + 1}.jpg`, checked});
        pictures.put({...picture, page: ids[i]});
      });
    }
    await new Promise(done => { transaction.oncomplete = done; });
    db.close();
    new BroadcastChannel("sheetcursor").postMessage("changed");
  }, pieces);
}

/** The ids of each stored piece's pages, by the piece's title. */
export const storedPages = (page: Page) => page.evaluate(() => new Promise<Record<string, string[]>>(done => {
  indexedDB.open("sheetcursor").onsuccess = event => {
    const db = (event.target as IDBOpenDBRequest).result, request = db.transaction("pieces").objectStore("pieces").getAll();
    request.onsuccess = () => {
      db.close();
      done(Object.fromEntries(request.result.map(({title, pages}: {title: string; pages: string[]}) => [title, pages])));
    };
  };
}));
