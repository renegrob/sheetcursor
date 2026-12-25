import type {Page} from "@playwright/test";
import {readFile, rm, writeFile} from "node:fs/promises";
import {fileURLToPath} from "node:url";
import {addPieces, expect, storedPages, test} from "./app.ts";
import {makePdf} from "./pdf.ts";

// Chrome's own made-up camera, for all tests; those without one hide it.
test.use({contextOptions: {reducedMotion: "reduce"},
  launchOptions: {args: ["--use-fake-device-for-media-stream", "--use-fake-ui-for-media-stream"]}});

/** Whoever adds a piece here has said before that notes needn't be read. */
test.beforeEach(({page}) => page.addInitScript(() =>
  localStorage.setItem("sheetcursor-scanner", JSON.stringify({choice: {agreed: false, version: ""}}))));

const window = (page: Page) => page.getByRole("dialog", {name: "Add sheet music", exact: true});
const rows = (page: Page) => window(page).getByRole("listitem");
const button = (page: Page, name: string) => page.getByRole("button", {name, exact: true});
const question = (page: Page) => page.getByRole("dialog", {name: "Discard these pages?"});
const file = (path: string) => readFile(fileURLToPath(new URL(path, import.meta.url)));

const picture = async (name: string) => ({name, mimeType: "image/jpeg", buffer: await file("../public/pieces/fuer-elise/page-1.jpg")});
const pdf = (name: string, pages: number, locked = false) =>
  ({name, mimeType: "application/pdf", buffer: Buffer.from(makePdf(Array(pages).fill({}), {locked}))});

/** The page of the example, badly out of focus. */
async function blurred(page: Page, name: string) {
  const base64 = await page.evaluate(async () => {
    const sheet = await createImageBitmap(await (await fetch("pieces/fuer-elise/page-1.jpg")).blob());
    const canvas = Object.assign(document.createElement("canvas"), {width: sheet.width, height: sheet.height}), context = canvas.getContext("2d")!;
    context.filter = "blur(6px)";
    context.drawImage(sheet, 0, 0);
    return canvas.toDataURL("image/jpeg").split(",")[1];
  });
  return {name, mimeType: "image/jpeg", buffer: Buffer.from(base64, "base64")};
}

type Files = string[] | Exclude<Parameters<ReturnType<Page["locator"]>["setInputFiles"]>[0], string | readonly string[]>;

async function open(page: Page) {
  await page.goto("./");
  await button(page, "Add sheet music").click();
  await expect(window(page)).toBeVisible();
}
/** Chooses files as a person does, with the button of this name. */
async function choose(page: Page, name: string, files: Files) {
  const chooser = page.waitForEvent("filechooser");
  await button(page, name).click();
  await (await chooser).setFiles(files);
}
const CHOOSE = "Choose pictures or PDF", MORE = "Add more pictures or PDF", ADD = "Add to library";
const names = (page: Page) => rows(page).locator(".name");

test("pictures and a PDF are chosen together, and become one piece whose pages are not read yet", async ({page, baseURL}) => {
  const requests: string[] = [];
  page.on("request", request => requests.push(request.url()));
  await open(page);
  await expect(window(page)).toContainText("never uploaded");
  await expect(window(page)).toContainText("protected by copyright");
  await choose(page, CHOOSE, [await picture("page 10.jpg"), await picture("page 2.jpg")]);
  await expect(names(page)).toHaveText(["page 2.jpg", "page 10.jpg"]);
  await expect(rows(page).first()).toContainText("Sharp");
  expect(requests.filter(url => /pdf/i.test(url))).toEqual([]);  // PDF.js only with the first PDF
  await choose(page, MORE, [pdf("page 3.pdf", 2)]);
  await expect(names(page)).toHaveText(["page 2.jpg", "page 10.jpg", "page 3, 1", "page 3, 2"]);
  await expect(button(page, ADD)).toBeEnabled();
  expect(requests.filter(url => /pdf\.worker/.test(url))).toHaveLength(1);
  expect(requests.filter(url => !url.startsWith(baseURL!) && !/^(blob|data):/.test(url))).toEqual([]);

  const title = window(page).getByLabel("Name");
  await expect(title).toHaveValue("page 2");
  await title.fill("Waltz");
  await button(page, ADD).click();
  await expect(window(page)).toBeHidden();
  const card = page.getByRole("link", {name: "Waltz"});
  await expect(card).toBeFocused();
  await expect(card).toContainText("4 pages");
  await expect(card).toContainText("Not read yet");
  await card.click();
  await expect(page.getByRole("heading", {name: "Waltz"})).toBeVisible();
  await expect(page.getByRole("main")).toContainText("not been read yet");
  await expect(page.getByRole("main").getByRole("img")).toHaveCount(4);
  await expect(page.getByRole("alert")).toHaveCount(0);
  await page.getByRole("link", {name: "Back to library"}).click();
  await button(page, "Add sheet music").click();
  await expect(button(page, CHOOSE)).toBeVisible();  // empty again
});

test("a bad picture says so in words, and can be looked at in full size, replaced or kept", async ({page}) => {
  await open(page);
  await choose(page, CHOOSE, [await picture("1.jpg"), await blurred(page, "2.jpg"), await blurred(page, "3.jpg")]);
  await expect(rows(page).nth(1)).toContainText("Blurred: better take it again");
  await expect(window(page)).toContainText("Pages to look at again: 2, 3");
  await button(page, "Look at page 2 in full size").click();
  const view = page.getByRole("dialog", {name: "Page 2", exact: true});
  await expect.poll(() => view.getByRole("img").evaluate((image: HTMLImageElement) => [image.naturalWidth, image.width])).toEqual([1600, 1600]);
  await view.getByRole("button", {name: "Close this window"}).click();

  const small = rows(page).nth(1).locator(".picture img"), ratio = () => small.evaluate((image: HTMLImageElement) => image.naturalWidth / image.naturalHeight);
  const before = await ratio();
  await button(page, "Turn page 2 to the right").click();
  await expect.poll(ratio).toBeCloseTo(1 / before, 1);
  await expect(button(page, "Turn page 2 to the right")).toBeFocused();

  await choose(page, "Replace page 2", [await picture("better.jpg")]);
  await expect(names(page)).toHaveText(["1.jpg", "better.jpg", "3.jpg"]);
  await expect(rows(page).nth(1)).toContainText("Sharp");
  await expect(button(page, "Replace page 2")).toBeFocused();
  await expect(window(page)).toContainText("Pages to look at again: 3");
  await button(page, ADD).click();  // the other bad one is kept
  await expect(page.getByRole("link", {name: /^1/})).toContainText("3 pages");
});

test("pages are put in order with buttons and by dragging, and removed", async ({page}) => {
  await open(page);
  await choose(page, CHOOSE, [await picture("1.jpg"), await picture("2.jpg"), await picture("3.jpg")]);
  await expect(button(page, ADD)).toBeEnabled();
  await button(page, "Move page 1 down").click();
  await expect(names(page)).toHaveText(["2.jpg", "1.jpg", "3.jpg"]);
  await expect(button(page, "Move page 2 down")).toBeFocused();
  const grip = (await rows(page).nth(2).locator(".grip").boundingBox())!, top = (await rows(page).first().boundingBox())!;
  await page.mouse.move(grip.x + 10, grip.y + 10);
  await page.mouse.down();
  await page.mouse.move(grip.x + 10, top.y + 10, {steps: 5});
  await expect(names(page)).toHaveText(["3.jpg", "2.jpg", "1.jpg"]);
  await page.mouse.up();
  await button(page, "Remove page 2").click();
  await expect(names(page)).toHaveText(["3.jpg", "1.jpg"]);
  await expect(button(page, "Remove page 2")).toBeFocused();
});

test("files that can't be opened are named with the reason, and the others stay", async ({page}) => {
  await open(page);
  await choose(page, CHOOSE, [await picture("good.jpg"), {name: "phone.heic", mimeType: "image/heic", buffer: Buffer.from("ftypheic")},
    pdf("secret.pdf", 1, true), {name: "torn.pdf", mimeType: "application/pdf", buffer: Buffer.from("%PDF-1.4")}]);
  const alert = window(page).getByRole("alert");
  await expect(alert).toContainText("“phone.heic” can't be opened");
  await expect(alert).toContainText("“secret.pdf” is locked with a password");
  await expect(alert).toContainText("“torn.pdf” can't be opened. It may be damaged.");
  await expect(names(page)).toHaveText(["good.jpg"]);
  await choose(page, MORE, [pdf("whole.pdf", 1), {...pdf("gap.pdf", 0), buffer: Buffer.from(makePdf([{}, {lost: true}, {lost: true}, {}]))}]);
  await expect(alert).toContainText("Some pages of “gap.pdf” could not be opened: 2, 3.");
  await expect(alert).toContainText("“phone.heic” can't be opened");  // still so
  await expect(names(page)).toHaveText(["good.jpg", "gap, 1", "gap, 4", "whole"]);
  await alert.getByRole("button", {name: "Close"}).click();
  await expect(alert).toBeHidden();
});

test("a piece keeps its pictures even if the chosen files are deleted before it is added", async ({page}, info) => {
  const paths = [info.outputPath("1.jpg"), info.outputPath("2.jpg")], {buffer} = await picture("");
  for (const path of paths) await writeFile(path, buffer);
  await open(page);
  await choose(page, CHOOSE, paths);
  await expect(button(page, ADD)).toBeEnabled();
  await rm(paths[0]);
  await writeFile(paths[1], "changed");
  await button(page, ADD).click();
  await page.getByRole("link", {name: /^1/}).click();
  await expect(page.getByRole("main").getByRole("img")).toHaveCount(2);
  expect(await page.evaluate(() => new Promise(done => {
    indexedDB.open("sheetcursor").onsuccess = event => {
      const store = (event.target as IDBOpenDBRequest).result.transaction("pictures").objectStore("pictures");
      store.getAll().onsuccess = async event => done(await Promise.all((event.target as IDBRequest).result
        .map(({picture}: {picture: Blob}) => createImageBitmap(picture).then(({width}) => width, () => "unreadable"))));
    };
  }))).toEqual([1600, 1600, 1600]);
});

test("without a connection the first PDF says so, and it works once there is one", async ({page}, info) => {
  const path = info.outputPath("a.pdf");  // the same file each time
  await writeFile(path, pdf("", 1).buffer);
  await open(page);
  for (const part of ["**/assets/pdf-*.js", "**/pdf.worker.js"]) {
    await page.route(part, route => route.abort());
    await choose(page, CHOOSE, [path]);
    await expect(window(page).getByRole("alert")).toContainText("Check the connection");
    await page.unroute(part);
  }
  await choose(page, CHOOSE, [path]);
  await expect(names(page)).toHaveText(["a"]);
  await expect(window(page).getByRole("alert")).toBeHidden();
});

test("a PDF opens in a browser of the age of Chrome 137", async ({page}) => {
  const makeOld = () => {
    for (const kind of [Map, WeakMap]) for (const name of ["getOrInsert", "getOrInsertComputed"]) Reflect.deleteProperty(kind.prototype, name);
    for (const name of ["toBase64", "toHex", "setFromBase64", "setFromHex"]) Reflect.deleteProperty(Uint8Array.prototype, name);
    for (const name of ["fromBase64", "fromHex"]) Reflect.deleteProperty(Uint8Array, name);
    Reflect.deleteProperty(Math, "sumPrecise");
  };
  await page.addInitScript(makeOld);
  let old = false;
  await page.route("**/pdf.worker.js", async route => {
    const response = await route.fetch();
    await route.fulfill({response, body: `(${makeOld})();\n${await response.text()}`});
    old = true;
  });
  await open(page);
  await choose(page, CHOOSE, [{...pdf("waltz.pdf", 0), buffer: Buffer.from(makePdf([{draw: "BT /F1 40 Tf 72 720 Td (Waltz) Tj ET"}, {draw: "0 0 72 72 re f"}]))}]);
  await expect(button(page, ADD)).toBeEnabled();
  await expect(names(page)).toHaveText(["waltz, 1", "waltz, 2"]);
  await expect(window(page).getByRole("alert")).toBeHidden();
  expect(old).toBe(true);
});

test("leaving asks before pictures are lost, however often Escape is pressed", async ({page}) => {
  await open(page);
  await page.keyboard.press("Escape");  // nothing to lose
  await expect(window(page)).toBeHidden();
  await button(page, "Add sheet music").click();
  await choose(page, CHOOSE, [await picture("1.jpg")]);
  await expect(rows(page)).toHaveCount(1);
  for (let i = 0; i < 4; i++) {
    await page.keyboard.press("Escape");
    await expect(question(page)).toBeVisible();
    await page.keyboard.press("Escape");
    await expect(question(page)).toBeHidden();
    await expect(rows(page)).toHaveCount(1);
  }
  await page.evaluate(() => document.querySelector<HTMLDialogElement>("dialog[open]")!.close());  // as a phone's back button may do
  await question(page).getByRole("button", {name: "Cancel"}).click();
  await expect(rows(page)).toHaveCount(1);
  let asked = 0;
  page.on("dialog", dialog => { asked++; void dialog.dismiss(); });
  await page.reload({timeout: 1000}).catch(() => {});
  expect(asked).toBe(1);

  await window(page).getByRole("button", {name: "Close this window"}).click();
  await question(page).getByRole("button", {name: "Discard"}).click();
  await expect(window(page)).toBeHidden();
  await button(page, "Add sheet music").click();
  await expect(rows(page)).toHaveCount(0);
  await expect.poll(() => drafted(page)).toBe(0);
});

test("a draft that never ends being stored doesn't keep the window from getting ready again", async ({page}) => {
  await page.clock.install();
  await open(page);
  await page.evaluate(() => { Object.defineProperty(IDBTransaction.prototype, "oncomplete", {set() {}}); });  // from now on
  await choose(page, CHOOSE, [await picture("a.jpg")]);
  await expect(rows(page)).toContainText("Sharp");
  await page.keyboard.press("Escape");
  await question(page).getByRole("button", {name: "Discard"}).click();
  await button(page, "Add sheet music").click();
  await expect(window(page)).toContainText("Getting ready…");
  await page.clock.fastForward(6000);
  await expect(window(page)).not.toContainText("Getting ready…");
  await choose(page, CHOOSE, [await picture("b.jpg")]);
  await expect(names(page)).toHaveText(["b.jpg"]);
});

test("the browser's back button changes the screen behind, and the pictures stay", async ({page}) => {
  await page.goto("./#piece/fuer-elise");
  await page.getByRole("link", {name: "Back to library"}).click();
  await button(page, "Add sheet music").click();
  await choose(page, CHOOSE, [await picture("Waltz.jpg")]);
  await expect(button(page, ADD)).toBeEnabled();
  await page.goBack();
  await expect(page.locator(".band")).toBeVisible();
  await expect(rows(page)).toHaveCount(1);
  await button(page, ADD).click();
  await expect(page.getByRole("link", {name: "Waltz"})).toBeFocused();
});

/** How many pages the drafts in the browser's storage have. */
const drafted = (page: Page) => page.evaluate(() => new Promise<number>(done => {
  indexedDB.open("sheetcursor").onsuccess = event => {
    const db = (event.target as IDBOpenDBRequest).result, request = db.transaction("drafts").objectStore("drafts").getAll();
    request.onsuccess = () => {
      db.close();
      done(request.result.reduce((sum: number, {pages}: {pages: unknown[]}) => sum + pages.length, 0));
    };
  };
}));

test("pages that were not added wait for the next visit, in the same order, and are added once", async ({page, context}) => {
  await open(page);
  await choose(page, CHOOSE, [await picture("1.jpg"), await blurred(page, "2.jpg"), await picture("3.jpg")]);
  await expect(button(page, ADD)).toBeEnabled();
  await button(page, "Move page 3 up").click();
  await window(page).getByLabel("Name").fill("Waltz");
  await expect.poll(() => drafted(page)).toBe(3);

  const next = await context.newPage(), line = next.getByText("3 pages were not added yet");
  await next.goto("./");
  await expect(next.getByRole("link", {name: "Für Elise"})).toBeVisible();
  await expect(line).toBeHidden();  // the other tab has them
  await page.close();  // without a question, as a phone does
  await next.reload();
  await expect(line).toBeVisible();
  await button(next, "Go on").click();
  await expect(names(next)).toHaveText(["1.jpg", "3.jpg", "2.jpg"]);
  await expect(rows(next).nth(2)).toContainText("Blurred");
  await expect(window(next).getByLabel("Name")).toHaveValue("Waltz");
  await choose(next, MORE, [await picture("4.jpg")]);
  await expect(button(next, ADD)).toBeEnabled();
  await button(next, ADD).click();
  await expect(next.getByRole("link", {name: "Waltz"})).toContainText("4 pages");
  await expect(line).toBeHidden();
  await next.reload();
  await expect(next.getByRole("link", {name: "Waltz"})).toBeVisible();
  await expect(next.getByText("not added yet")).toBeHidden();
  expect(await drafted(next)).toBe(0);
});

test("pages from the last visit can be discarded, after a question", async ({page, context}) => {
  await open(page);
  await choose(page, CHOOSE, [await picture("1.jpg")]);
  await expect.poll(() => drafted(page)).toBe(1);
  await page.close();
  const next = await context.newPage(), line = next.getByText("1 page was not added yet");
  await next.goto("./");
  await button(next, "Discard").click();
  await question(next).getByRole("button", {name: "Cancel"}).click();
  await expect(line).toBeVisible();
  await button(next, "Discard").click();
  await question(next).getByRole("button", {name: "Discard"}).click();
  await expect(line).toBeHidden();
  await expect(button(next, "Add sheet music")).toBeFocused();
  expect(await drafted(next)).toBe(0);
});

test("a full disk is named with the space needed, and the pictures stay in the window", async ({page}) => {
  await open(page);
  const elise = await picture("1.jpg");
  await page.evaluate(() => {
    const put = IDBObjectStore.prototype.put;
    IDBObjectStore.prototype.put = function (...args) {
      if (this.name === "pictures") throw new DOMException("", "QuotaExceededError");
      return put.apply(this, args);
    };
  });
  await choose(page, CHOOSE, Array.from({length: 5}, (_, i) => ({...elise, name: `${i}.jpg`})));
  await expect(button(page, ADD)).toBeEnabled();
  for (const [width, height] of [[1280, 720], [390, 844], [844, 390]]) {
    await page.setViewportSize({width, height});
    await button(page, ADD).click();
    const alert = window(page).getByRole("alert");
    await expect(alert).toContainText(/not enough space on this device.*2 MB/);
    expect(await alert.evaluate(alert => {
      const a = alert.getBoundingClientRect();
      return [...alert.closest("dialog")!.querySelectorAll("form button, form input")].filter(el => !alert.contains(el)).map(el => el.getBoundingClientRect())
        .some(b => a.left < b.right && a.right > b.left && a.top < b.bottom && a.bottom > b.top);
    })).toBe(false);
    await button(page, ADD).click({trial: true});  // nothing lies over it
  }
  await expect(rows(page)).toHaveCount(5);
  await expect(button(page, ADD)).toBeFocused();
  expect(Object.keys(await storedPages(page))).toEqual(["Für Elise"]);
  while (await rows(page).count()) await button(page, "Remove page 1").click();
  await choose(page, CHOOSE, [elise]);
  await expect(button(page, ADD)).toBeEnabled();
  await expect(window(page).getByRole("alert")).toBeHidden();  // it was about the pages from before
});

test("a new piece is shown even if the list was filtered by a tag", async ({page}) => {
  await page.goto("./");
  await addPieces(page, {title: "Aria", tags: ["slow"]});
  await button(page, "slow").click();
  await button(page, "Add sheet music").click();
  await choose(page, CHOOSE, [await picture("Waltz.jpg")]);
  await button(page, ADD).click();
  await expect(page.getByRole("link", {name: "Waltz"})).toBeFocused();
});

test("a computer shows its camera and takes one page after the other", async ({page}) => {
  await open(page);
  await button(page, "From camera").click();
  const camera = page.getByRole("dialog", {name: "Take a picture"});
  await button(page, "Take the picture").click();
  await expect(camera).toBeHidden();
  await expect(rows(page)).toHaveCount(1);
  const running = () => page.evaluate(() => [...document.querySelectorAll("video")].some(video => video.srcObject));
  await expect.poll(running).toBe(false);
  await button(page, "Take the next page").click();
  await camera.getByRole("button", {name: "Close this window"}).click();
  await expect(rows(page)).toHaveCount(1);
  await expect.poll(running).toBe(false);
  await expect(window(page).getByLabel("Name")).toHaveValue("");

  await button(page, "Remove page 1").click();  // there is no file of it
  await page.getByRole("dialog", {name: "Remove page 1?"}).getByRole("button", {name: "Remove", exact: true}).click();
  await expect(rows(page)).toHaveCount(0);
});

test("a photo from the camera is not lost without a word: not when it can't be stored, nor when removed while it is checked", async ({page}) => {
  await page.addInitScript(() => {
    const encode = OffscreenCanvas.prototype.convertToBlob, decode = globalThis.createImageBitmap;
    let failed = false;
    OffscreenCanvas.prototype.convertToBlob = async function (options) {
      if (failed) return encode.call(this, options);
      failed = true;
      throw new DOMException("", "EncodingError");
    };
    Object.assign(window, {createImageBitmap: async (blob: Blob) => {
      await new Promise(go => Object.assign(window, {go}));
      return decode(blob);
    }});
  });
  await open(page);
  await button(page, "From camera").click();
  const camera = page.getByRole("dialog", {name: "Take a picture"});
  await button(page, "Take the picture").click();
  await expect(camera.getByRole("alert")).toContainText("could not be taken");
  await button(page, "Take the picture").click();
  await expect(camera).toBeHidden();
  await expect(rows(page)).toContainText("Checking…");
  await button(page, "Remove page 1").click();
  await page.getByRole("dialog", {name: "Remove page 1?"}).getByRole("button", {name: "Cancel"}).click();
  await page.evaluate(() => (window as any).go());
  await expect(rows(page)).toContainText("Replace");
});

test("a camera whose picture can't be shown is switched off again", async ({page}) => {
  await page.addInitScript(() => {
    const start = navigator.mediaDevices.getUserMedia.bind(navigator.mediaDevices);
    navigator.mediaDevices.getUserMedia = async wanted => {
      const stream = await start(wanted);
      Object.assign(window, {track: stream.getTracks()[0]});
      return stream;
    };
    HTMLMediaElement.prototype.play = async () => { throw new DOMException("", "NotSupportedError"); };
  });
  await open(page);
  await button(page, "From camera").click();
  await expect(page.getByRole("alert")).toContainText("The camera could not be opened");
  expect(await page.evaluate(() => (window as any).track.readyState)).toBe("ended");
});

test("a camera that can't be used says so, and without one there is no button", async ({page}) => {
  await page.addInitScript(() => {
    navigator.mediaDevices.getUserMedia = async () => { throw new DOMException("", "NotAllowedError"); };
  });
  await open(page);
  await button(page, "From camera").click();
  await expect(page.getByRole("alert")).toContainText("The camera could not be opened");
  await page.addInitScript(() => { navigator.mediaDevices.enumerateDevices = async () => []; });
  await open(page);
  await expect(button(page, CHOOSE)).toBeVisible();
  await expect(button(page, "From camera")).toHaveCount(0);
});

test.describe("on a touch screen", () => {
  test.use({hasTouch: true, isMobile: true, viewport: {width: 390, height: 844}});

  test("the camera button opens the device's own camera app", async ({page}) => {
    await page.goto("./");
    await button(page, "Add sheet music").tap();
    const chooser = page.waitForEvent("filechooser");
    await button(page, "From camera").tap();
    const field = (await chooser).element();
    expect([await field.getAttribute("capture"), await field.getAttribute("accept")]).toEqual(["environment", "image/*"]);
    await (await chooser).setFiles([await picture("17000000.jpg")]);
    await expect(rows(page)).toHaveCount(1);
  });
});
