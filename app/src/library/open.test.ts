import {expect, onTestFinished, test} from "vitest";
import {Settings} from "../settings/settings.svelte.ts";
import {Library} from "./library.svelte.ts";
import {scans} from "../../tests/scans.ts";
import {pageOf} from "../scanner/layout.ts";
import type {Edit} from "../score/correct.ts";
import {closePiece, notesOf, openPiece, withEdits} from "./open.ts";

/** A library with the example, to which these pictures are joined as further pages. */
async function libraryWith(...pictures: string[]) {
  const name = `test-${crypto.randomUUID()}`;
  onTestFinished(() => void indexedDB.deleteDatabase(name));
  const library = new Library(new Settings({getItem: () => null, setItem: () => {}} as unknown as Storage), name, "/pieces/");
  await library.ready;
  const id = await library.add("New", pictures.map(name => ({name, picture: new Blob([name]), thumbnail: new Blob([name])})));
  await library.join("fuer-elise", id);
  return library;
}

test("a piece opens with the pages that have notes, names the others, and releases its pictures", async () => {
  const library = await libraryWith("scanned", "waiting"), [, scanned] = await library.pagesOf("fuer-elise");
  await library.saveScan(scanned.id, {homr: "1", raw: scans.mayer, at: 5});

  const {piece, missing} = await openPiece(library, "fuer-elise"), [elise, , waiting] = await library.pagesOf("fuer-elise");
  expect(piece).toMatchObject({id: "fuer-elise", title: "Für Elise", composer: "Ludwig van Beethoven", tempo: 72});
  expect(piece.pages).toEqual([{id: elise.id, number: 1, ...elise.example}, {id: scanned.id, number: 2, ...pageOf(scans.mayer)}]
    .map(page => ({...page, picture: expect.stringMatching(/^blob:/)})));
  expect([missing, piece.gaps]).toEqual([[waiting], [{id: waiting.id, number: 3, before: 2}]]);

  const [{picture: address}] = piece.pages;
  expect((await (await fetch(address)).blob()).size).toBeGreaterThan(1000);
  closePiece(piece);
  await expect(fetch(address)).rejects.toThrow();
});

test("a page whose second reading failed is still shown with the first", async () => {
  const library = await libraryWith("scanned"), [, scanned] = await library.pagesOf("fuer-elise");
  await library.saveScan(scanned.id, {homr: "1", raw: scans.mayer, at: 5});
  await library.fail(scanned.id, "failed");
  const {piece, missing} = await openPiece(library, "fuer-elise");
  expect([piece.pages.length, missing]).toEqual([2, []]);
  closePiece(piece);
});

test("opened again, a piece keeps what didn't change, and a page that is read again its picture", async () => {
  const library = await libraryWith("blank", "one", "two"), [, blank, one, two] = await library.pagesOf("fuer-elise");
  await library.fail(blank.id, "empty");
  await library.saveScan(two.id, {homr: "1", raw: scans.mayer, at: 5});
  const {piece: before} = await openPiece(library, "fuer-elise");
  expect([before.pages.map(page => page.number), before.gaps]).toEqual([[1, 4], [{id: one.id, number: 3, before: 1}]]);  // none for a page without staves

  await library.saveScan(one.id, {homr: "1", raw: scans.mayer, at: 6});
  await library.saveScan(two.id, {homr: "1", raw: scans.beyer, at: 7});
  const {piece} = await openPiece(library, "fuer-elise", before);
  expect([piece.pages.map(page => page.number), piece.gaps]).toEqual([[1, 3, 4], []]);
  expect(piece.pages[0]).toBe(before.pages[0]);
  expect(piece.pages[2]).toEqual({...before.pages[1], ...pageOf(scans.beyer)});

  await library.arrange("fuer-elise", [two.id]);
  const {piece: last} = await openPiece(library, "fuer-elise", piece);
  await expect(fetch(piece.pages[0].picture)).rejects.toThrow();  // released, as it is no longer shown
  expect((await fetch(last.pages[0].picture)).ok).toBe(true);
  closePiece(last);
});

test("a page comes with its corrections, and is a new object only when they changed elsewhere", async () => {
  const library = await libraryWith(), [{id, example}] = await library.pagesOf("fuer-elise"), edits: Edit[] = [{when: 1, kind: "delete", note: 0}];
  const {piece: before} = await openPiece(library, "fuer-elise"), again = async (piece = before) => (await openPiece(library, "fuer-elise", piece)).piece;
  await library.saveEdits([{page: id, read: null, before: [], after: edits}]);
  const piece = await again(), [page] = piece.pages;
  expect(page).toEqual({...before.pages[0], edits});
  expect(page.xml).toBe(before.pages[0].xml);
  expect((await notesOf(library, "fuer-elise")).pages).toEqual([{id, ...example, edits}]);

  const here = {...before, pages: [withEdits(before.pages[0], edits)]};  // corrected on the screen before it was stored
  expect((await again(here)).pages[0]).toBe(here.pages[0]);
  await library.saveEdits([{page: id, read: null, before: edits, after: []}]);
  expect((await again(piece)).pages[0]).toEqual(before.pages[0]);
  closePiece(piece);
});
