import {afterEach, beforeAll, expect, test, vi} from "vitest";
import {makePdf} from "../../tests/pdf.ts";
import {Adding} from "./adding.svelte.ts";

let jpeg: Blob;
beforeAll(async () => {
  const canvas = new OffscreenCanvas(60, 80);
  canvas.getContext("2d")!.fillRect(0, 0, 30, 30);
  jpeg = await canvas.convertToBlob({type: "image/jpeg"});
});

afterEach(() => { vi.unstubAllGlobals(); });

const picture = (name: string) => new File([jpeg], name, {type: "image/jpeg"});
const pdf = (name: string, pages: number) => new File([makePdf(Array(pages).fill({}))], name, {type: "application/pdf"});
const names = (adding: Adding) => adding.pages.map(page => page.name);

test("files are sorted by name with numbers in order, and a PDF's pages stay together", async () => {
  const adding = new Adding();
  await adding.add([picture("p10.jpg"), pdf("p3.pdf", 2), picture("p2.jpg")]);
  expect(names(adding)).toEqual(["p2.jpg", "p3, 1", "p3, 2", "p10.jpg"]);
  await adding.add([picture("a.jpg")]);  // later ones follow
  expect(names(adding).at(-1)).toBe("a.jpg");
  expect(adding.title).toBe("p2");
});

test("each page waits in its place, and can be moved and removed while others are being opened", async () => {
  const adding = new Adding(), done = adding.add([picture("1.jpg"), pdf("2.pdf", 3), picture("3.jpg")]);
  expect([names(adding), adding.busy]).toEqual([["1.jpg", "2.pdf", "3.jpg"], true]);
  adding.move(adding.pages[2].id, -1);
  adding.remove(adding.pages[0].id);
  await done;
  expect([names(adding), adding.busy]).toEqual([["3.jpg", "2, 1", "2, 2", "2, 3"], false]);
});

test("a new picture takes the place of the old one, which stays if the new one can't be opened", async () => {
  const adding = new Adding();
  await adding.add([picture("1.jpg"), picture("2.jpg"), picture("3.jpg")]);
  const second = adding.pages[1].id;
  await adding.add([new File(["no picture"], "broken.heic", {type: "image/heic"})], {instead: second});
  expect([names(adding), adding.problems]).toEqual([["1.jpg", "2.jpg", "3.jpg"], [expect.objectContaining({name: "broken.heic", kind: "picture", instead: second})]]);
  await adding.add([picture("new.jpg")], {instead: second});
  expect([names(adding), adding.problems]).toEqual([["1.jpg", "new.jpg", "3.jpg"], []]);
});

test("a page is turned by a quarter, and one that is removed meanwhile stays away", async () => {
  const adding = new Adding(), size = async () => { const {width, height} = await createImageBitmap(adding.pages[0].picture!.picture); return [width, height]; };
  await adding.add([picture("1.jpg"), picture("2.jpg")]);
  const [first, second] = adding.pages;
  await adding.turn(first.id);
  expect([await size(), names(adding)]).toEqual([[80, 60], ["1.jpg", "2.jpg"]]);
  expect(adding.pages[0].id).not.toBe(first.id);  // a draft stores the picture of each page once
  const {id} = adding.pages[0];
  await Promise.all([adding.turn(id), adding.turn(id)]);
  expect(await size()).toEqual([60, 80]);
  const turning = adding.turn(second.id);
  adding.remove(second.id);
  await turning;
  expect(names(adding)).toEqual(["1.jpg"]);
});

test("PDFs that can't be opened are named with the reason, and the other files are added", async () => {
  const adding = new Adding();
  const locked = new File([makePdf([{}], {locked: true})], "a.pdf"), damaged = new File(["%PDF-1.4 broken"], "b.pdf");
  await adding.add([locked, damaged, picture("c.jpg")]);
  expect(adding.problems).toMatchObject([{name: "a.pdf", kind: "locked"}, {name: "b.pdf", kind: "damaged"}]);
  expect(names(adding)).toEqual(["c.jpg"]);

  await adding.add([picture("d.jpg")]);  // that solves nothing
  expect(adding.problems).toHaveLength(2);
  await adding.add([new File([makePdf([{}])], "a.pdf")]);  // another one of the same name, as some phones call every photo
  expect(adding.problems).toHaveLength(2);
  await adding.add([damaged]);
  expect(adding.problems.map(({name}) => name)).toEqual(["a.pdf", "b.pdf"]);  // told again, but once
});

test("a PDF with bad pages gives the others and the numbers of the missing ones, wherever they are", async () => {
  const adding = new Adding(), kids = [{}, {lost: true}, {}, {}];
  const decode = globalThis.createImageBitmap;
  let count = 0;
  vi.stubGlobal("createImageBitmap", (blob: Blob) => ++count === 3 ? Promise.reject(new DOMException("", "InvalidStateError")) : decode(blob));
  await adding.add([new File([makePdf(kids)], "w.pdf")]);
  expect(names(adding)).toEqual(["w, 1", "w, 3"]);
  expect(adding.problems).toMatchObject([{name: "w.pdf", kind: "rest", missing: [2, 4]}]);
  expect(adding.busy).toBe(false);
});

test("a PDF of which no page can be decoded counts as damaged, not as a lost connection", async () => {
  const adding = new Adding();
  vi.stubGlobal("createImageBitmap", () => Promise.reject(new DOMException("", "InvalidStateError")));
  await adding.add([pdf("w.pdf", 2)]);
  expect([adding.pages, adding.problems]).toMatchObject([[], [{name: "w.pdf", kind: "damaged"}]]);
});

test("clearing stops a PDF after the page at hand, and nothing of it appears later", async () => {
  const adding = new Adding(), made = vi.spyOn(HTMLCanvasElement.prototype, "toBlob");
  const done = adding.add([pdf("long.pdf", 30)]);
  await vi.waitFor(() => expect(adding.pages.length).toBeGreaterThan(1), 10_000);  // PDF.js is loaded first
  const before = made.mock.calls.length;
  adding.clear();
  await done;
  expect(made.mock.calls.length).toBeLessThanOrEqual(before + 1);
  expect([adding.pages, adding.title, adding.busy]).toEqual([[], "", false]);
  made.mockRestore();
});
