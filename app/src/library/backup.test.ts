import {afterEach, expect, onTestFinished, test, vi} from "vitest";
import {Settings} from "../settings/settings.svelte.ts";
import {BackupError, exportPieces, importPieces, makeBackup, readBackup} from "./backup.ts";
import {Library} from "./library.svelte.ts";
import {isBackedUp, type Scan} from "./types.ts";
import {unzip, zip} from "./zip.ts";

afterEach(() => { vi.restoreAllMocks(); });

const none = {getItem: () => null, setItem: () => {}} as unknown as Storage;

/** Its own database, with the example only. */
async function fresh() {
  const name = `test-${crypto.randomUUID()}`, settings = new Settings(none), library = new Library(settings, name, "/pieces/");
  onTestFinished(() => void indexedDB.deleteDatabase(name));
  await library.ready;
  return {library, settings};
}

const bytes = (...values: number[]) => new Blob([new Uint8Array(values)], {type: "image/png"});
/** With something that a later version of the scanner may add. */
const scan = (xml: string, more = {}): Scan => ({homr: "1", at: 5, raw: {xml, width: 100, height: 200, systems: [], timePrinted: [true], heads: [], barLines: [], later: [1], ...more} as any});

/** With two pieces beside the example. "Étude" has a page read twice and checked, one that failed, and one that waits. */
async function filled() {
  const {library, settings} = await fresh();
  const etude = await library.add("Étude 1/2", [
    {name: "IMG 1.png", picture: bytes(0, 255, 80, 75, 5, 6), thumbnail: bytes(1)},
    {name: "b", picture: new Blob(["two"], {type: "image/jpeg"}), thumbnail: bytes(2)},
    {name: "c", picture: new Blob(["three"]), thumbnail: bytes(3)},
  ]);
  const [a, b, c] = library.pieces.find(piece => piece.id === etude)!.pages;
  await library.saveScan(a, scan("<old/>"));
  await library.saveEdits([{page: a, read: 5, before: [], after: [{when: 1, kind: "delete", note: 7}]}]);
  await library.saveScan(a, scan("<new/>", {sure: {symbols: {}, staves: [2], notes: [0, null]}}));
  await library.saveEdits([{page: a, read: 5, before: [], after: [{when: 1, kind: "delete", note: 3}, {when: 2, kind: "right", bar: 1}]}]);
  await library.check(a, true);
  await library.fail(b, "failed", "memory");
  await library.arrange(etude, [c, a, b]);
  await library.update(etude, {tags: ["slow", "für dich"]});
  settings.savePiece(etude, {tempo: 63, pedal: false, pedalRule: "bass", instrument: "guitar", sounds: {guitar: "crunch"}});
  const waltz = await library.add("Waltz", [{name: "w", picture: bytes(9), thumbnail: bytes(8)}]);
  return {library, settings, etude, waltz};
}

/** All that is kept of the pieces, without ids and dates of pages and changes. */
async function contents(library: Library) {
  return Promise.all((await library.contentsOf(library.pieces.map(piece => piece.id))).map(async ({piece, pages, settings}) => ({
    title: piece.title, composer: piece.composer, tags: piece.tags, tempo: piece.tempo, created: piece.created, settings,
    pages: await Promise.all(pages.map(async ({page, picture, thumbnail}) => ({
      ...page, id: "", piece: page.piece === piece.id, picture: [...new Uint8Array(await picture.arrayBuffer())], type: picture.type,
      thumbnail: [...new Uint8Array(await thumbnail.arrayBuffer())],
    }))),
  })));
}
const withoutPrevious = (all: Awaited<ReturnType<typeof contents>>) =>
  all.map(piece => ({...piece, pages: piece.pages.map(({previousEdits, ...page}) => ({...page, previous: null}))}));
const titles = (library: Library) => library.pieces.map(piece => piece.title);
const everything = (library: Library) => exportPieces(library, library.pieces.map(piece => piece.id));

test("everything comes back as it was, but for the previous scans, and is backed up", async () => {
  const {library} = await filled(), before = await contents(library);
  expect(before[0].pages[1]).toMatchObject({previous: scan("<old/>"), previousEdits: [{note: 7}], edits: [{note: 3}, {bar: 1}]});
  const {library: other} = await fresh();
  await other.remove(["fuer-elise"]);
  const file = await everything(library);
  expect(await file.text()).not.toContain("<old/>");
  const backup = await readBackup(file);
  await importPieces(other, backup, backup.pieces.map(({piece}) => piece.id));
  expect(await contents(other)).toEqual(withoutPrevious(before));
  expect(other.pieces.map(piece => piece.id)).toEqual(library.pieces.map(piece => piece.id));
  expect(other.pieces.every(isBackedUp)).toBe(true);
});

test("one piece or some are exported, and of a file only the chosen ones are imported", async () => {
  const {library, etude, waltz} = await filled(), read = async (...ids: string[]) => readBackup(await exportPieces(library, ids));
  expect((await read(waltz)).pieces.map(({piece}) => piece.title)).toEqual(["Waltz"]);
  const two = await read(etude, waltz), {library: other} = await fresh();
  expect(two.pieces.map(({piece}) => piece.title)).toEqual(["Étude 1/2", "Waltz"]);
  await importPieces(other, two, [waltz]);
  expect(titles(other)).toEqual(["Für Elise", "Waltz"]);
  await library.remove([waltz]);  // in another tab, say
  await expect(exportPieces(library, [etude, waltz])).rejects.toMatchObject({kind: "failed"});
});

test("a piece that is there gets a copy beside it, and nothing else changes", async () => {
  const {library, settings, etude} = await filled();
  await library.saveDraft("draft", "Not added yet", [{id: "p", name: "p", camera: false, verdict: "good", picture: bytes(7), thumbnail: bytes(7)}]);
  const draft = await library.openDraft("draft"), file = await exportPieces(library, [etude, "fuer-elise"]), backup = await readBackup(file);
  expect(await file.text()).not.toContain("Not added yet");
  await library.update(etude, {title: "Mine"});
  settings.savePiece(etude, {tempo: 90});
  const before = library.pieces, [mine] = (await contents(library)).filter(piece => piece.title === "Mine");
  await importPieces(library, backup, [etude, "fuer-elise"]);
  expect(titles(library)).toEqual(["Étude 1/2", "Für Elise", "Für Elise", "Mine", "Waltz"]);
  expect(library.pieces).toEqual(expect.arrayContaining(before));
  expect((await contents(library)).find(piece => piece.title === "Mine")).toEqual(mine);
  expect(await library.openDraft("draft")).toEqual(draft);
  expect(draft!.pages).toHaveLength(1);
  const ids = library.pieces.flatMap(piece => piece.pages);
  expect(new Set(ids).size).toBe(ids.length);
  expect(settings.forPiece(library.pieces[0].id).tempo).toBe(63);
});

test("a full disk during the import leaves the library as it was, and says what is needed", async () => {
  const {library: from} = await filled(), backup = await readBackup(await everything(from));
  const {library, settings} = await fresh(), before = library.pieces;
  const put = IDBObjectStore.prototype.put;
  let count = 0;
  vi.spyOn(IDBObjectStore.prototype, "put").mockImplementation(function(this: IDBObjectStore, value: unknown) {
    if (this.name === "pictures" && ++count === 4) throw new DOMException("", "QuotaExceededError");
    return put.call(this, value);
  });
  const all = backup.pieces.map(({piece}) => piece.id);
  await expect(importPieces(library, backup, all)).rejects.toMatchObject({kind: "full", needed: expect.any(Number)});
  expect(library.pieces).toEqual(before);
  expect(await contents(library)).toHaveLength(1);
  expect(all.map(id => settings.forPiece(id))).toEqual([{}, {}, {}]);
});

test("what can't be read back is left out and named, and the others are exported", async () => {
  const {library, etude, waltz} = await filled(), sound = await makeBackup(library, [etude, waltz]);
  expect([(await readBackup(sound.file!)).pieces.length, sound.left, sound.gone]).toEqual([2, [], []]);
  const [page] = await library.pagesOf(waltz);
  await library.saveScan(page.id, {...scan("<a/>"), raw: {xml: "<a/>"} as any});
  const {file, left} = await makeBackup(library, [etude, waltz]);
  expect(left).toEqual([waltz]);
  expect((await readBackup(file!)).pieces.map(({piece}) => piece.id)).toEqual([etude]);
  expect(await makeBackup(library, [waltz])).toEqual({file: null, left: [waltz], gone: []});
  await library.remove([waltz]);  // as in another tab
  const later = await makeBackup(library, [waltz, etude]);
  expect([later.left, later.gone, (await readBackup(later.file!)).pieces.length]).toEqual([[], [waltz], 1]);
});

test("a storage that fails as a whole blames no piece", async () => {
  const {library, waltz} = await filled();
  vi.spyOn(IDBDatabase.prototype, "transaction").mockImplementation(() => { throw new DOMException("", "UnknownError"); });
  await expect(makeBackup(library, [waltz])).rejects.toMatchObject({kind: "failed"});
});

test("a picture keeps its type, but one that isn't a picture's has none", async () => {
  const {library} = await fresh(), types = ["image/webp", "image/x-icon", "text/html", "image/svg+xml"];
  const id = await library.add("Types", types.map(type => ({name: type, picture: new Blob(["x"], {type}), thumbnail: bytes(1)})));
  const {pieces: [{pages}]} = await readBackup(await exportPieces(library, [id]));
  expect(pages.map(({picture}) => picture.type)).toEqual(["image/webp", "image/x-icon", "", ""]);
});

test("a file that was unpacked and zipped again with one folder around everything can be read", async () => {
  const all = [...await unzip(await altered({}))];
  const around = (folder: string) => all.map(([name, data]): [string, Blob] => [`${folder}/${name}`, data]);
  const mac: [string, Blob] = ["__MACOSX/My backup/._sheetcursor.json", new Blob(["x"])];
  expect((await readBackup(await zip([...around("My backup"), mac]))).pieces).toHaveLength(1);
  expect(await kindOf(await zip([...around("a"), ...around("b")]))).toBe("other");
});

test("the folder around everything may have a name that isn't UTF-8, as Windows writes it", async () => {
  const all = [...await unzip(await altered({}))];
  const bytes = new Uint8Array(await (await zip(all.map(([name, data]) => [`Etude/${name}`, data]))).arrayBuffer());
  for (let i = 0; i < bytes.length; i++) if (String.fromCharCode(...bytes.subarray(i, i + 6)) === "Etude/") bytes[i] = 0x90;  // É in code page 437
  expect((await readBackup(new Blob([bytes]))).pieces).toHaveLength(1);
});

test("a piece without a title gets the file's name", async () => {
  const file = await altered({[PIECE]: (piece: any) => ({...piece, title: " "})});
  const title = async (file: Blob) => (await readBackup(file)).pieces[0].piece.title;
  expect(await title(new File([file], "My songs.zip"))).toBe("My songs");
  expect(await title(file)).toBe("Untitled");
});

/** The export of a small piece with some of its files replaced, or taken away with null. */
async function altered(files: Record<string, unknown>) {
  const {library} = await fresh();
  const id = await library.add("Small", [{name: "a", picture: bytes(1, 2, 3), thumbnail: bytes(4)}]);
  await library.saveScan(library.pieces.find(piece => piece.id === id)!.pages[0], scan("<a/>"));
  const all = await unzip(await exportPieces(library, [id]));
  for (const [name, value] of Object.entries(files)) {
    if (typeof value === "function") all.set(name, new Blob([JSON.stringify(value(JSON.parse(await all.get(name)!.text())))]));
    else if (value === null) all.delete(name);
    else all.set(name, new Blob([value as string]));
  }
  return zip([...all]);
}
const kindOf = (file: Blob) => readBackup(file).then(() => "sound", error => error instanceof BackupError ? error.kind : String(error));
const LIST = "sheetcursor.json", PIECE = "piece-1/piece.json", SCAN = "piece-1/page-1.scan.json";
const page = (values: object) => (piece: any) => ({...piece, pages: [{...piece.pages[0], ...values}]});

test("a file that is cut off or changed on the way is damaged", async () => {
  const file = await altered({}), {size} = file;
  expect(await kindOf(file)).toBe("sound");  // its scan doesn't tell how sure the reader was
  expect(await kindOf(await altered({[SCAN]: (scan: any) => ({...scan, raw: {...scan.raw, sure: null}})}))).toBe("sound");
  for (let tenth = 0; tenth < 10; tenth++) expect(await kindOf(file.slice(0, size * tenth / 10)), `${tenth}/10`).toBe("damaged");
  expect(await kindOf(file.slice(0, size - 1))).toBe("damaged");
  const all = new Uint8Array(await file.arrayBuffer()), picture = all.findIndex((_, i) => all[i] === 1 && all[i + 1] === 2 && all[i + 2] === 3);
  all[picture] ^= 1;
  expect(await kindOf(new Blob([all]))).toBe("damaged");  // the checksum
});

test("only a file with corrections is refused by an app that doesn't know them", async () => {
  const format = async (library: Library, title: string) =>
    JSON.parse(await (await unzip(await exportPieces(library, [library.pieces.find(piece => piece.title === title)!.id]))).get(LIST)!.text()).format;
  const {library} = await filled();
  expect([await format(library, "Étude 1/2"), await format(library, "Waltz")]).toEqual([2, 1]);
});

test("files of a newer version and of other programs are told apart", async () => {
  expect(await kindOf(await altered({[LIST]: (list: any) => ({...list, format: 3, pieces: "other"})}))).toBe("newer");
  expect(await kindOf(await altered({[LIST]: (list: any) => ({...list, app: "Other"})}))).toBe("other");
  expect(await kindOf(await altered({[LIST]: null}))).toBe("other");
  expect(await kindOf(new Blob(["%PDF-1.7 and more"]))).toBe("other");
});

test.each<[string, Record<string, unknown>]>([
  ["a list that isn't JSON", {[LIST]: "{"}],
  ["no pieces", {[LIST]: (list: any) => ({...list, pieces: []})}],
  ["a missing piece", {[PIECE]: null}],
  ["the same piece twice", {[LIST]: (list: any) => ({...list, pieces: [list.pieces[0], list.pieces[0]]})}],
  ["a title that is no text", {[PIECE]: (piece: any) => ({...piece, title: {}})}],
  ["an id that means something else to the browser", {[PIECE]: (piece: any) => ({...piece, id: "__proto__"})}],
  ["a tag that is no text", {[PIECE]: (piece: any) => ({...piece, tags: [1]})}],
  ["no pages", {[PIECE]: (piece: any) => ({...piece, pages: []})}],
  ["something else than a correction", {[PIECE]: page({edits: [{when: 1, kind: "transpose"}]})}],
  ["corrections that are no list", {[PIECE]: page({edits: {}})}],
  ["an unknown state", {[PIECE]: page({state: "odd"})}],
  ["a missing picture", {"piece-1/page-1.png": null}],
  ["a picture that is a web page", {[PIECE]: page({picture: "page-1.html"}), "piece-1/page-1.html": "<script>"}],
  ["a picture of another folder", {[PIECE]: page({picture: "../sheetcursor.json"})}],
  ["fewer pages than listed", {[LIST]: (list: any) => ({...list, pieces: [{...list.pieces[0], pages: 2}]})}],
  ["an empty line of a scan", {[SCAN]: (scan: any) => ({...scan, raw: {...scan.raw, systems: [null]}})}],
  ["a line of a scan without edges", {[SCAN]: (scan: any) => ({...scan, raw: {...scan.raw, systems: [{edge: [], unit: 1, staves: 2}]}})}],
  ["an empty head", {[SCAN]: (scan: any) => ({...scan, raw: {...scan.raw, heads: [null]}})}],
  ["an empty bar line", {[SCAN]: (scan: any) => ({...scan, raw: {...scan.raw, barLines: [null]}})}],
  ["an empty line of an example", {[PIECE]: page({example: "e.json"}),
    "piece-1/e.json": JSON.stringify({xml: "<a/>", layout: {width: 1, height: 1, systems: [null]}})}],
  ["a scan without notes", {[SCAN]: (scan: any) => ({...scan, raw: {...scan.raw, xml: undefined}})}],
])("%s makes a file damaged", async (_, files) => {
  expect(await kindOf(await altered(files))).toBe("damaged");
});
