import {expect, onTestFinished, test} from "vitest";
import {scanned, XS, type Tab} from "../../tests/tablature.ts";
import {VERSION} from "../frets/read.ts";
import type {Edit} from "../score/correct.ts";
import {readPage} from "../score/read.ts";
import {Settings} from "../settings/settings.svelte.ts";
import {exportPieces, importPieces, readBackup} from "./backup.ts";
import {Library} from "./library.svelte.ts";
import {closePiece, openPiece} from "./open.ts";
import {readTabs} from "./tab.ts";

const line: Tab = {signs: XS.map((x, i) => ({x, frets: {6: i}, beams: [0, 0]}))};

/** A library with a piece of one page, read by a version of the app that left tablature out. */
async function libraryWith(systems: Tab[][]) {
  const name = `test-${crypto.randomUUID()}`;
  onTestFinished(() => void indexedDB.deleteDatabase(name));
  const library = new Library(new Settings({getItem: () => null, setItem: () => {}} as unknown as Storage), name, "/pieces/"), {raw, page} = scanned(systems);
  await library.ready;
  const picture = await page.convertToBlob(), id = await library.add("Song", [{name: "1", picture, thumbnail: picture}]), [{id: first}] = await library.pagesOf(id);
  await library.saveScan(first, {homr: "1", raw, at: 5});
  return {library, id, page: first, scan: async () => (await library.pagesOf(id))[0].scan!};
}

test("an older piece gets its tablature once, and has it when it is opened", async () => {
  const {library, id, scan} = await libraryWith([[line]]), {piece: before} = await openPiece(library, id), {changed} = library.pieces.find(piece => piece.id === id)!;
  await Promise.all([readTabs(library, id), readTabs(library, id)]);
  const {tab} = await scan();
  expect(tab).toMatchObject({version: VERSION, lines: [{system: 0, stems: true}]});
  expect(library.pieces.find(piece => piece.id === id)!.changed).toBe(changed);  // nothing to back up

  const {piece} = await openPiece(library, id, before), [page] = piece.pages;
  expect([page === before.pages[0], page.picture === before.pages[0].picture, readPage(page.xml, page.layout).lines]).toEqual([false, true, 1]);
  await readTabs(library, id);
  expect((await openPiece(library, id, piece)).piece.pages[0]).toBe(page);
  closePiece(piece);
});

test("tablature read by an older version is read again, unless something in it was corrected", async () => {
  const {library, id, page, scan} = await libraryWith([[line]]), old = {version: VERSION - 1, lines: []};
  await library.saveTab(page, 5, old);
  await readTabs(library, id);
  expect((await scan()).tab!.version).toBe(VERSION);

  await library.saveTab(page, 5, old);
  const edit = (note: number): Edit => ({when: note, kind: "delete", note});
  await library.saveEdits([{page, read: 5, before: [], after: [edit(1000016)]}]);
  await readTabs(library, id);
  expect((await scan()).tab).toEqual(old);
  await library.saveEdits([{page, read: 5, before: [edit(1000016)], after: [edit(3)]}]);  // in the notes above
  await readTabs(library, id);
  expect((await scan()).tab!.version).toBe(VERSION);
});

test("a page without tablature isn't looked at, and one that was read again meanwhile keeps nothing old", async () => {
  const {library, id, page, scan} = await libraryWith([[]]);
  await readTabs(library, id);
  expect((await scan()).tab).toBeUndefined();
  await library.saveTab(page, 4, {version: VERSION, lines: []});
  expect((await scan()).tab).toBeUndefined();
});

test("an export has what was read of the tablature", async () => {
  const {library, id, scan} = await libraryWith([[line]]);
  await readTabs(library, id);
  const backup = await readBackup(await exportPieces(library, [id])), {tab} = await scan();
  expect(backup.pieces[0].pages[0].page.scan!.tab).toEqual(tab);
  await importPieces(library, backup, [id]);
  const copy = library.pieces.find(piece => piece.title === "Song" && piece.id !== id)!;
  expect((await library.pagesOf(copy.id))[0].scan!.tab).toEqual(tab);
});
