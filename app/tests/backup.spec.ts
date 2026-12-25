import type {Download, Page} from "@playwright/test";
import {execFile} from "node:child_process";
import {readFile, writeFile} from "node:fs/promises";
import {promisify} from "node:util";
import {addPieces, expect, storedPages, test} from "./app.ts";

test.use({contextOptions: {reducedMotion: "reduce"}});

/** Without a window of the browser to choose the place, as in Firefox and Safari. */
test.beforeEach(({page}) => page.addInitScript(() => { delete (window as any).showSaveFilePicker; }));

const button = (page: Page, name: string) => page.getByRole("button", {name, exact: true});
const dialog = (page: Page, name: string) => page.getByRole("dialog", {name, exact: true});
const card = (page: Page, title: string) => page.getByRole("listitem").filter({has: page.getByText(title, {exact: true})});
const titles = (page: Page) => page.locator(".piece b");
const message = (page: Page) => page.getByRole("status").last();
const hint = (page: Page) => page.getByRole("region", {name: "Backup"});
const importing = (page: Page) => dialog(page, "Choose what to import");

async function openWith(page: Page, ...made: Parameters<typeof addPieces>[1][]) {
  await page.goto("./");
  await addPieces(page, ...made);
  await expect(titles(page)).toHaveCount(made.length + 1);
}
async function choose(page: Page, title: string, item: string) {
  await button(page, `More for ${title}`).click();
  await page.getByRole("menuitem", {name: item, exact: true}).click();
}
/** In the open window for an export. */
async function startDownload(page: Page): Promise<Download> {
  const download = page.waitForEvent("download");
  await dialog(page, "Export").getByRole("button", {name: "Save"}).click();
  return download;
}
async function save(page: Page): Promise<Download> {
  const download = await startDownload(page);
  await dialog(page, "Export").getByRole("button", {name: "Yes, it's saved"}).click();
  await expect(dialog(page, "Export")).toBeHidden();
  return download;
}
async function importFile(page: Page, file: Parameters<ReturnType<Page["locator"]>["setInputFiles"]>[0]) {
  const chooser = page.waitForEvent("filechooser");
  await button(page, "Import").click();
  await (await chooser).setFiles(file as string);
}
/** The first page of the piece was read just now, as if by the scanner. `waiting`: its second page not yet. */
const saveScan = (page: Page, title: string, waiting = false) => page.evaluate(([title, waiting]) => new Promise<void>(done => {
  indexedDB.open("sheetcursor").onsuccess = event => {
    const db = (event.target as IDBOpenDBRequest).result, transaction = db.transaction(["pieces", "pages"], "readwrite");
    const [pieces, pages] = ["pieces", "pages"].map(name => transaction.objectStore(name));
    const change = (store: IDBObjectStore, id: string, values: object) => {
      store.get(id).onsuccess = ({target}) => store.put({...(target as IDBRequest).result, ...values});
    };
    const raw = {xml: "<a/>", width: 1, height: 1, systems: [], timePrinted: [], heads: [], barLines: []};
    change(pages, `${title} 1`, {state: "ready", checked: false, scan: {homr: "1", at: Date.now(), raw}, example: undefined});
    if (waiting) change(pages, `${title} 2`, {state: "waiting", example: undefined});
    else pages.get(`${title} 2`).onsuccess = ({target}) => { if ((target as IDBRequest).result) change(pages, `${title} 2`, {state: "failed"}); };
    change(pieces, title, {changed: Date.now()});
    transaction.oncomplete = () => {
      db.close();
      new BroadcastChannel("sheetcursor").postMessage("changed");
      done();
    };
  };
}), [title, waiting] as const);

test("a piece is exported, which says what is in the file, and counts as backed up until it changes", async ({page}) => {
  await openWith(page, {title: "Étude: 1/2", pages: [true, true]});
  await expect(card(page, "Étude: 1/2")).toContainText("Not backed up");
  await expect(card(page, "Für Elise")).not.toContainText("Not backed up");
  await choose(page, "Étude: 1/2", "Delete");
  await expect(dialog(page, "Delete “Étude: 1/2”?")).toContainText("Not everything here is backed up.");
  await page.keyboard.press("Escape");

  await choose(page, "Étude: 1/2", "Export");
  await expect(dialog(page, "Export")).toContainText("pictures and notes");
  await expect(dialog(page, "Export")).toContainText(/1 piece · \d+ MB/);
  await expect(dialog(page, "Export").getByRole("button", {name: "Share"})).toHaveCount(0);
  const file = await save(page);
  expect(file.suggestedFilename()).toBe("Étude 1 2.zip");
  await expect(message(page)).toContainText("Saved as Étude 1 2.zip");
  await expect(dialog(page, "Export")).toBeHidden();
  await expect(card(page, "Étude: 1/2")).not.toContainText("Not backed up");
  await choose(page, "Étude: 1/2", "Delete");
  await expect(dialog(page, "Delete “Étude: 1/2”?")).not.toContainText("backed up");
  await page.keyboard.press("Escape");

  await choose(page, "Étude: 1/2", "Rename and tag");
  await dialog(page, "Rename and tag").getByLabel("Name").fill("Étude");
  await page.keyboard.press("Enter");
  await expect(card(page, "Étude")).toContainText("Not backed up");

  const {stdout} = await promisify(execFile)("python3", ["-I", "-c",
    "import sys, zipfile\nz = zipfile.ZipFile(sys.argv[1])\nassert z.testzip() is None\nprint(*sorted(z.namelist()))", await file.path()]);
  expect(stdout.trim().split(" ")).toEqual(["piece-1/page-1.example.json", "piece-1/page-1.jpg", "piece-1/page-1.small.jpg",
    "piece-1/page-2.example.json", "piece-1/page-2.jpg", "piece-1/page-2.small.jpg", "piece-1/piece.json", "sheetcursor.json"]);
});

test("everything is exported, and imported with ticks: what is there already starts without one and becomes a copy", async ({page}) => {
  await openWith(page, {title: "Aria"}, {title: "Waltz", tags: ["slow"]});
  await button(page, "Export everything").click();
  await expect(dialog(page, "Export")).toContainText("3 pieces");
  const file = await save(page);
  expect(file.suggestedFilename()).toMatch(/^sheetcursor-\d{4}-\d\d-\d\d\.zip$/);
  await expect(page.locator(".piece", {hasText: "Not backed up"})).toHaveCount(0);

  await choose(page, "Waltz", "Delete");
  await dialog(page, "Delete “Waltz”?").getByRole("button", {name: "Delete"}).click();
  await expect(titles(page)).toHaveText(["Aria", "Für Elise"]);
  await importFile(page, await file.path());
  const ticks = importing(page).getByRole("checkbox");
  await expect(ticks).toHaveCount(3);
  await expect(importing(page).getByRole("checkbox", {checked: true})).toHaveCount(1);
  await expect(importing(page).getByRole("checkbox", {name: "Waltz"})).toBeChecked();
  await expect(importing(page).locator("label", {hasText: "Aria"})).toContainText("Already in the library. Importing adds a second copy.");
  await importing(page).getByRole("checkbox", {name: "Waltz"}).uncheck();
  await expect(importing(page).getByRole("button", {name: "Import", exact: true})).toBeDisabled();
  await importing(page).getByRole("checkbox", {name: "Waltz"}).check();
  await importing(page).getByRole("checkbox", {name: "Aria"}).check();
  await importing(page).getByRole("button", {name: "Import 2"}).click();
  await expect(message(page)).toContainText("2 pieces imported");
  await expect(titles(page)).toHaveText(["Aria", "Aria", "Für Elise", "Waltz"]);
  await expect(card(page, "Waltz")).toContainText("slow");
  await expect(page.locator(".piece", {hasText: "Not backed up"})).toHaveCount(0);
  await expect(button(page, "Import")).toBeFocused();
  await page.locator(".piece a", {hasText: "Waltz"}).click();
  await expect(page.locator(".band")).toBeVisible();
});

test("a download counts as a backup only once the person says that the file is there", async ({page}) => {
  await openWith(page, {title: "Aria"});
  await choose(page, "Aria", "Export");
  const window = dialog(page, "Export");
  await startDownload(page);
  await expect(window).toContainText("The download of Aria.zip has started. Is the file there?");
  await window.getByRole("button", {name: "Not yet"}).click();
  await expect(window.getByRole("button", {name: "Save"})).toBeFocused();  // to try again
  await startDownload(page);
  await page.keyboard.press("Escape");
  await expect(card(page, "Aria")).toContainText("Not backed up");
});

test("where the browser asks for the place, only a file that was written counts as a backup", async ({page}) => {
  await page.addInitScript(() => {
    const answers = ["cancelled", "full", "aborted", "written"], done: unknown[] = Object.assign(window, {done: []}).done;
    (window as any).showSaveFilePicker = async ({suggestedName}: {suggestedName: string}) => {
      const answer = answers.shift();
      if (answer === "cancelled") throw new DOMException("", "AbortError");
      return {name: `my ${suggestedName}`, createWritable: async () => ({
        write: async (data: Blob) => { done.push(data.size > 1e5); },
        close: async () => { if (answer === "full") throw new DOMException("", "QuotaExceededError");
          if (answer === "aborted") throw new DOMException("", "AbortError");  // by the browser, not the person
          done.push("closed"); },
        abort: async () => {},
      })};
    };
  });
  await openWith(page, {title: "Aria"});
  await choose(page, "Aria", "Export");
  const window = dialog(page, "Export"), save = window.getByRole("button", {name: "Save"});
  await save.click();
  await expect(save).toBeEnabled();
  await expect(window.getByRole("alert")).toHaveCount(0);
  await save.click();
  const failed = "The file could not be saved. Perhaps there is no space left. Try another place.";
  await expect(window.getByRole("alert")).toHaveText(failed);
  await save.click();
  await expect.poll(() => page.evaluate(() => (globalThis as any).done.length)).toBe(2);
  await expect(window.getByRole("alert")).toHaveText(failed);
  await expect(card(page, "Aria")).toContainText("Not backed up");
  await save.click();
  await expect(message(page)).toContainText("Saved as my Aria.zip");
  await expect(window).toBeHidden();
  await expect(card(page, "Aria")).not.toContainText("Not backed up");
  expect(await page.evaluate(() => (globalThis as any).done)).toEqual([true, true, true, "closed"]);
});

test("a piece whose stored pages are damaged is named, and the others are exported without it", async ({page}) => {
  await openWith(page, {title: "Aria"}, {title: "Waltz"});
  await page.evaluate(() => new Promise(done => {
    indexedDB.open("sheetcursor").onsuccess = event => {
      const pages = (event.target as IDBOpenDBRequest).result.transaction("pages", "readwrite").objectStore("pages");
      pages.get("Waltz 1").onsuccess = got => { pages.put({...(got.target as IDBRequest).result, scan: {homr: "1", at: 1, raw: {}}}).onsuccess = done; };
    };
  }));
  await choose(page, "Waltz", "Export");
  const window = dialog(page, "Export");
  await expect(window.getByRole("alert")).toHaveText("This can't be exported, because what is stored of it is damaged: Waltz");
  await expect(window.getByRole("button", {name: "Save"})).toBeDisabled();
  await page.keyboard.press("Escape");
  await button(page, "Export everything").click();
  await expect(window.getByRole("alert")).toHaveText("This can't be exported, because what is stored of it is damaged: Waltz. The file has the others.");
  await expect(window).toContainText("2 pieces");
  await startDownload(page);
  await expect(window.getByRole("alert")).toContainText("damaged: Waltz");
  await window.getByRole("button", {name: "Not yet"}).click();
  await expect(window.getByRole("alert")).toContainText("damaged: Waltz");
  await save(page);
  await expect(message(page)).toContainText("damaged: Waltz");
  await expect(card(page, "Waltz")).toContainText("Not backed up");
  await expect(card(page, "Aria")).not.toContainText("Not backed up");
});

test("a piece that another tab deletes meanwhile is left out, and not called damaged", async ({page}) => {
  await openWith(page, {title: "Aria"}, {title: "Waltz"});
  await page.evaluate(() => new Promise(done => {  // the message to this tab is still on its way
    indexedDB.open("sheetcursor").onsuccess = event => {
      (event.target as IDBOpenDBRequest).result.transaction("pieces", "readwrite").objectStore("pieces").delete("Waltz").onsuccess = done;
    };
  }));
  await button(page, "Export everything").click();
  const window = dialog(page, "Export");
  await expect(window).toContainText("2 pieces");
  await expect(window.getByRole("alert")).toHaveText("Not in the file, because it was deleted meanwhile: Waltz");
});

test("the tempo set in another tab is in the file, and a change here leaves it", async ({page, context}) => {
  await openWith(page);
  const other = await context.newPage();
  await other.goto("./#piece/fuer-elise");
  await other.getByRole("slider", {name: "Tempo"}).press("End");
  await choose(page, "Für Elise", "Export");
  expect((await readFile(await (await save(page)).path())).includes('"settings":{"tempo":200}')).toBe(true);
  await page.locator(".piece a").click();
  await page.keyboard.press("p");  // the pedal
  await other.reload();
  await expect(other.getByRole("slider", {name: "Tempo"})).toHaveAttribute("aria-valuetext", "200 quarter notes per minute");
});

test("only an export of everything says that pages not added yet are left out", async ({page}) => {
  await openWith(page, {title: "Aria"});
  await button(page, "Add sheet music").click();
  await page.locator("dialog[open] input[type=file]").first().setInputFiles("public/pieces/fuer-elise/page-1.jpg");
  await expect(page.locator("dialog[open] .save")).toBeEnabled();
  await expect.poll(() => page.evaluate(() => new Promise(done => {
    indexedDB.open("sheetcursor").onsuccess = event => {
      const db = (event.target as IDBOpenDBRequest).result;
      db.transaction("drafts").objectStore("drafts").count().onsuccess = got => { db.close(); done((got.target as IDBRequest).result); };
    };
  }))).toBe(1);
  await page.reload();
  await choose(page, "Aria", "Export");
  await expect(dialog(page, "Export").getByRole("button", {name: "Save"})).toBeEnabled();
  await expect(dialog(page, "Export")).not.toContainText("not added yet");
  await page.keyboard.press("Escape");
  await button(page, "Export everything").click();
  await expect(dialog(page, "Export")).toContainText("Pages that were not added yet are not in the file.");
});

test("without a place to store, imported pictures don't need the file any more", async ({page}, info) => {
  await openWith(page);
  await choose(page, "Für Elise", "Export");
  const all = await readFile(await (await save(page)).path()), path = info.outputPath("backup.zip");
  await writeFile(path, all);
  await page.addInitScript(() => Object.defineProperty(window, "indexedDB", {value: undefined}));
  await page.reload();
  await importFile(page, path);
  await importing(page).getByRole("checkbox").check();
  await importing(page).getByRole("button", {name: "Import 1"}).click();
  await expect(titles(page)).toHaveCount(2);
  await writeFile(path, "gone");
  await page.locator(".piece:not([data-piece=fuer-elise]) a").click();
  await expect.poll(() => page.locator(".page img").evaluateAll(all => all.map(img => (img as HTMLImageElement).naturalWidth))).toEqual([1600]);
});

test("the selected pieces are exported together", async ({page}) => {
  await openWith(page, {title: "Aria"}, {title: "Waltz"});
  await button(page, "Select").click();
  await expect(button(page, "Export")).toBeDisabled();
  for (const name of ["Aria", "Waltz"]) await page.getByRole("checkbox", {name}).click();
  await button(page, "Export").click();
  await expect(dialog(page, "Export")).toContainText("2 pieces");
  await save(page);
  await expect(page.locator(".piece", {hasText: "Not backed up"})).toHaveCount(0);
});

test("a file that can't be imported says why, and a full disk what is needed", async ({page}) => {
  await openWith(page, {title: "Aria"});
  await choose(page, "Aria", "Export");
  const all = await readFile(await (await save(page)).path());
  const stored = await storedPages(page);
  const window = page.locator("dialog[open]");
  for (const [buffer, reason] of [
    [all.subarray(0, all.length / 2), "This file is damaged. Nothing was changed."],
    [Buffer.from("%PDF"), "This is not a file that SheetCursor exported. Nothing was changed."],
  ] as const) {
    await importFile(page, {name: "a.zip", mimeType: "application/zip", buffer});
    await expect(window.getByRole("alert")).toHaveText(reason);
    await page.keyboard.press("Escape");
  }
  await page.evaluate(() => { IDBObjectStore.prototype.put = () => { throw new DOMException("", "QuotaExceededError"); }; });
  await importFile(page, {name: "a.zip", mimeType: "application/zip", buffer: all});
  await importing(page).getByRole("checkbox", {name: "Aria"}).check();
  await importing(page).getByRole("button", {name: "Import 1"}).click();
  await expect(window.getByRole("alert")).toContainText(/There is not enough space on this device\. About \d+ MB is needed\. Nothing was changed\./);
  expect(await storedPages(page)).toEqual(stored);
});

test.describe("on a phone", () => {
  test.use({hasTouch: true, isMobile: true, viewport: {width: 390, height: 844}});

  test("the file can be shared too, and counts as a backup only if it was", async ({page}) => {
    await page.addInitScript(() => {
      const answers = [new DOMException("", "AbortError"), new DOMException("", "NotAllowedError"), null];
      navigator.canShare = data => !!data?.files?.length;
      navigator.share = async data => {
        (window as any).shared = data!.files!.map(file => [file.name, file.type]);
        const answer = answers.shift();
        if (answer) throw answer;
      };
    });
    await openWith(page, {title: "Aria"});
    await choose(page, "Aria", "Export");
    const share = dialog(page, "Export").getByRole("button", {name: "Share"});
    await share.click();
    await expect(share).toBeEnabled();  // the person closed the device's window
    await expect(dialog(page, "Export").getByRole("alert")).toHaveCount(0);
    await share.click();
    await expect(dialog(page, "Export").getByRole("alert")).toHaveText("This device can't share the file. Save it instead.");
    await expect(card(page, "Aria")).toContainText("Not backed up");
    await share.click();
    await expect(dialog(page, "Export")).toBeHidden();
    await expect(card(page, "Aria")).not.toContainText("Not backed up");
    expect(await page.evaluate(() => (window as any).shared)).toEqual([["Aria.zip", "application/zip"]]);
  });
});

test("once a piece is read, a backup is suggested, and not again after closing it", async ({page}) => {
  await openWith(page, {title: "Aria", pages: [true, true]}, {title: "Waltz"});
  await expect(hint(page)).toHaveCount(0);
  await saveScan(page, "Aria", true);
  await expect(card(page, "Aria")).toContainText("Not checked yet");  // the library has seen the change
  await expect(hint(page)).toHaveCount(0);  // its second page is still to be read
  await saveScan(page, "Aria");
  await expect(hint(page)).toContainText("aren't backed up yet");
  await hint(page).getByRole("button", {name: "Not now"}).click();
  await expect(hint(page)).toHaveCount(0);
  await page.reload();
  await expect(card(page, "Aria")).toContainText("Not backed up");
  await expect(hint(page)).toHaveCount(0);

  await saveScan(page, "Waltz");
  await hint(page).getByRole("button", {name: "Export"}).click();
  await expect(dialog(page, "Export")).toContainText("1 piece");
  await save(page);
  await expect(hint(page)).toHaveCount(0);
  await expect(card(page, "Waltz")).not.toContainText("Not backed up");
});

test("the storage on this device is told as an estimate, and that the browser may delete it", async ({page}) => {
  await page.addInitScript(() => {
    navigator.storage.estimate = async () => ({usage: 46.2e6, quota: 120e9});
    navigator.storage.persist = async () => false;
  });
  await openWith(page);
  const storage = page.getByRole("region", {name: "Storage on this device"});
  await expect(storage).toContainText("About 47 MB of about 120 GB");
  await expect(storage).toContainText("Browsers only give an estimate.");
  await expect(storage).not.toContainText("may delete");  // it was not asked yet
  await choose(page, "Für Elise", "Export");
  const file = await save(page);
  await importFile(page, await file.path());
  await importing(page).getByRole("checkbox").check();
  await importing(page).getByRole("button", {name: "Import 1"}).click();
  await expect(storage).toContainText("may delete");
});
