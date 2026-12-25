import {afterEach, expect, onTestFinished, test, vi} from "vitest";
import type {Edit} from "../score/correct.ts";
import {Settings} from "../settings/settings.svelte.ts";
import {Library} from "./library.svelte.ts";
import {isBackedUp, type Scan} from "./types.ts";

afterEach(() => { vi.restoreAllMocks(); vi.unstubAllGlobals(); });

/** An empty database for one test, in which the example was already added and deleted. */
async function emptied() {
  const name = fresh(), library = await open(name);
  await library.remove(["fuer-elise"]);
  return {name, library};
}
function fresh() {
  const name = `test-${crypto.randomUUID()}`;
  onTestFinished(() => void indexedDB.deleteDatabase(name));
  return name;
}
async function open(name: string, settings = new Settings(memory()), examples = "/pieces/") {
  const library = new Library(settings, name, examples);
  await library.ready;
  return library;
}
function memory(): Storage {
  const items = new Map<string, string>();
  return {getItem: (key: string) => items.get(key) ?? null, setItem: (key: string, value: string) => void items.set(key, value)} as Storage;
}

const pictures = (...names: string[]) => names.map(name => ({name, picture: new Blob([`picture ${name}`]), thumbnail: new Blob([`small ${name}`])}));
const scan = (xml: string): Scan => ({homr: "1", at: 5, raw: {xml, width: 100, height: 200, systems: [], timePrinted: [], heads: [], barLines: [], sure: null}});
const edit = (note: number, when = note): Edit => ({when, kind: "delete", note});
const titles = (library: Library) => library.pieces.map(piece => piece.title);
const names = async (library: Library, piece: string) => (await library.pagesOf(piece)).map(page => page.name);
const record = (library: Library, id: string) => library.pieces.find(piece => piece.id === id)!;

/** From now on `spoil` is called with each picture that is stored, counted from 1. */
function onPicture(spoil: (count: number, store: IDBObjectStore, request: () => IDBRequest) => IDBRequest) {
  const put = IDBObjectStore.prototype.put;
  let count = 0;
  vi.spyOn(IDBObjectStore.prototype, "put").mockImplementation(function(this: IDBObjectStore, value: unknown) {
    const request = () => put.call(this, value);
    return this.name === "pictures" ? spoil(++count, this, request) : request();
  });
}
/** From now on no database can be opened. */
const failingOpen = (reason: string) =>
  vi.spyOn(IDBFactory.prototype, "open").mockImplementation(() => { throw new DOMException("", reason); });
/** From now on even to name it throws. */
function forbidden(name: "indexedDB" | "localStorage") {
  const usual = Object.getOwnPropertyDescriptor(globalThis, name)!;
  Object.defineProperty(globalThis, name, {configurable: true, get() { throw new DOMException("", "SecurityError"); }});
  onTestFinished(() => void Object.defineProperty(globalThis, name, usual));
}
const full = (count: number, _: unknown, request: () => IDBRequest) => {
  if (count === 3) throw new DOMException("", "QuotaExceededError");
  return request();
};

test("a piece is there after reopening, by title, and can be renamed and tagged", async () => {
  const {name, library} = await emptied();
  const id = await library.add("Zebra", pictures("a", "b"));
  await library.add("Etude 10", pictures("c"));
  await library.add("Étude 2", pictures("d"));
  expect(titles(library)).toEqual(["Étude 2", "Etude 10", "Zebra"]);

  const again = await open(name), [page, second] = await again.pagesOf(id);
  expect(again.pieces).toEqual(library.pieces);
  expect(record(again, id)).toMatchObject({title: "Zebra", tags: [], tempo: 100, pages: [page.id, second.id], exported: null});
  expect(page).toEqual({id: page.id, piece: id, name: "a", state: "waiting", checked: false, scan: null, previous: null});
  expect(await (await again.picture(second.id)).text()).toBe("picture b");
  expect(await (await again.thumbnail(second.id)).text()).toBe("small b");

  await again.update(id, {title: "Ape", tags: ["slow"]});
  expect((await open(name)).pieces[0]).toMatchObject({id, title: "Ape", tags: ["slow"]});
});

test("tags are added to what several pieces have by then, all or none, and count as a change only where they are new", async () => {
  const {name, library} = await emptied(), other = await open(name);
  const [a, b] = [await library.add("A", pictures("a")), await library.add("B", pictures("b"))];
  await other.update(a, {tags: ["theirs"]});
  await library.update(b, {tags: ["new"]});
  const {changed} = record(library, b);
  vi.spyOn(Date, "now").mockReturnValue(changed + 1000);
  await library.addTags([a, b, "gone"], ["new"]);
  expect(library.pieces).toMatchObject([{tags: ["theirs", "new"], changed: changed + 1000}, {tags: ["new"], changed}]);
  await library.addTags([a, b], []);
  expect(record(library, b).changed).toBe(changed);

  const put = IDBObjectStore.prototype.put;
  let count = 0;
  vi.spyOn(IDBObjectStore.prototype, "put").mockImplementation(function(this: IDBObjectStore, value: unknown) {
    if (++count === 2) throw new DOMException("", "QuotaExceededError");
    return put.call(this, value);
  });
  await expect(library.addTags([a, b], ["more"])).rejects.toMatchObject({kind: "full"});
  expect((await open(name)).pieces.map(piece => piece.tags)).toEqual([["theirs", "new"], ["new"]]);
});

test("a change of the content counts as changed, an export or a failed reading doesn't", async () => {
  const {library} = await emptied(), id = await library.add("A", pictures("a")), [page] = record(library, id).pages;
  let time = Date.now() + 1000;
  vi.spyOn(Date, "now").mockImplementation(() => time);
  const changes = async (change: Promise<unknown>) => {
    const before = record(library, id).changed;
    await change;
    time += 1000;
    return record(library, id).changed > before;
  };
  expect(await changes(library.markExported([record(library, id)]))).toBe(false);
  expect(await changes(library.fail(page, "failed", "memory"))).toBe(false);
  expect(await changes(library.update(id, {tags: ["x"]}))).toBe(true);
  expect(await changes(library.saveScan(page, scan("1")))).toBe(true);
  expect(await changes(library.check(page, true))).toBe(true);
  expect(await changes(library.arrange(id, [page]))).toBe(true);
});

test("removing pieces removes their pages, pictures and settings, and no others", async () => {
  const {name} = await emptied(), storage = memory(), settings = new Settings(storage), library = await open(name, settings);
  const [a, b, c] = [await library.add("A", pictures("a")), await library.add("B", pictures("b")), await library.add("C", pictures("c"))];
  for (const id of [a, b, c]) settings.savePiece(id, {tempo: 50});
  const pages = [a, b, c].map(id => record(library, id).pages[0]);
  await library.remove([a, c]);
  expect(titles(library)).toEqual(["B"]);
  expect(await library.pagesOf(a)).toEqual([]);
  await expect(library.picture(pages[0])).rejects.toMatchObject({kind: "failed"});
  expect((await library.picture(pages[1])).size).toBeGreaterThan(0);
  expect([a, b, c].map(id => new Settings(storage).forPiece(id))).toEqual([{}, {tempo: 50}, {}]);
});

test("arrange, split and join move pages with their scans and marks, and a piece without pages goes away", async () => {
  const {library} = await emptied(), id = await library.add("Book", pictures("a", "b", "c", "d"));
  const [a, b, c, d] = record(library, id).pages;
  await library.saveScan(c, scan("c"));
  await library.check(c, true);
  await library.saveEdits([{page: c, read: 5, before: [], after: [edit(1)]}]);
  await library.arrange(id, [c, a, b]);
  expect(await names(library, id)).toEqual(["c", "a", "b"]);
  await expect(library.picture(d)).rejects.toThrow();

  const song = await library.split(id, [c, b], "Song");
  expect(titles(library)).toEqual(["Book", "Song"]);
  expect([await names(library, id), await names(library, song)]).toEqual([["a"], ["c", "b"]]);
  expect((await library.pagesOf(song))[0]).toMatchObject({piece: song, checked: true, scan: scan("c"), edits: [edit(1)]});

  await library.join(id, song);
  expect(titles(library)).toEqual(["Book"]);
  expect(await names(library, id)).toEqual(["a", "c", "b"]);
  expect((await library.pagesOf(id))[1]).toMatchObject({piece: id, checked: true, scan: scan("c"), edits: [edit(1)]});
  expect(await (await library.picture(c)).text()).toBe("picture c");

  await library.join(id, id);  // nothing to do, and nothing lost
  expect(await names(library, id)).toEqual(["a", "c", "b"]);
  await library.arrange(id, []);
  expect(library.pieces).toEqual([]);
});

test("a second scan keeps the first, and one can go back; a new reading isn't checked", async () => {
  const {library} = await emptied(), id = await library.add("A", pictures("a")), [page] = record(library, id).pages;
  const now = async () => (await library.pagesOf(id))[0];
  await library.fail(page, "failed", "memory");
  expect(await now()).toMatchObject({state: "failed", reason: "memory"});
  await library.saveScan(page, scan("1"));
  expect(await now()).toMatchObject({state: "ready", reason: undefined, scan: scan("1"), previous: null});
  await library.usePrevious(page);  // there is none
  await library.check(page, true);
  await library.fail(page, "failed", "gpu");
  expect(await now()).toMatchObject({state: "failed", checked: true, scan: scan("1")});
  await library.saveScan(page, scan("2"));
  expect(await now()).toMatchObject({state: "ready", checked: false, scan: scan("2"), previous: scan("1")});
  await library.check(page, true);
  await library.usePrevious(page);
  expect(await now()).toMatchObject({state: "ready", checked: false, scan: scan("1"), previous: scan("2")});
});

test("full storage in the middle leaves nothing behind and tells the space needed", async () => {
  const {name, library} = await emptied(), added = pictures("private name", "b", "c");
  onPicture(full);
  const error = await library.add("A", added).catch(error => error);
  expect(error).toMatchObject({name: "StorageError", kind: "full", needed: added.reduce((sum, p) => sum + p.picture.size + p.thumbnail.size, 0)});
  expect(String(error)).not.toContain("private name");
  expect(library.pieces).toEqual([]);
  expect((await open(name)).pieces).toEqual([]);
  await library.add("B", pictures("b"));  // and it goes on
  expect(titles(library)).toEqual(["B"]);
});

test("a transaction that ends badly after all its requests succeeded counts as failed", async () => {
  const {name, library} = await emptied(), {getAll} = IDBObjectStore.prototype;
  const last = vi.spyOn(IDBObjectStore.prototype, "getAll").mockImplementation(function(this: IDBObjectStore) {
    const request = getAll.call(this);
    request.addEventListener("success", () => this.transaction.abort());
    return request;
  });
  await expect(library.add("A", pictures("a"))).rejects.toMatchObject({kind: "failed"});
  last.mockRestore();
  expect(library.pieces).toEqual([]);
  expect((await open(name)).pieces).toEqual([]);
});

test.for([["QuotaExceededError", "full"], ["UnknownError", "failed"], ["AbortError", "failed"]])(
  "a library that can't be opened (%s) isn't shown as an empty one", async ([reason, kind]) => {
    const {name, library} = await emptied(), id = await library.add("A", pictures("a"));
    const failing = failingOpen(reason), closed = new Library(new Settings(memory()), name, "/pieces/");
    await expect(closed.ready).rejects.toMatchObject({name: "StorageError", kind});
    expect([closed.temporary, closed.pieces]).toEqual([false, []]);
    await expect(closed.add("B", pictures("b"))).rejects.toMatchObject({kind});
    await expect(closed.pagesOf(id)).rejects.toMatchObject({kind});
    failing.mockRestore();
    const again = await open(name);
    expect(titles(again)).toEqual(["A"]);
    expect(await names(again, id)).toEqual(["a"]);
  });

test("a first start that fails for another reason than full storage says so", async () => {
  onPicture(() => { throw new DOMException("", "UnknownError"); });
  const library = new Library(new Settings(memory()), fresh(), "/pieces/");
  await expect(library.ready).rejects.toMatchObject({kind: "failed"});
  expect(library.temporary).toBe(false);
});

test("two tabs show the same, and one can delete what the other works on", async () => {
  const {name, library: one} = await emptied(), two = await open(name);
  const id = await one.add("A", pictures("a", "b")), [a, b] = record(one, id).pages;
  await vi.waitFor(() => expect(two.pieces).toEqual(one.pieces));
  const other = await two.add("B", pictures("c"));
  await vi.waitFor(() => expect(titles(one)).toEqual(["A", "B"]));

  await two.arrange(id, [b]);
  await one.saveScan(a, scan("late"));
  expect(await names(one, id)).toEqual(["b"]);
  await two.remove([id]);
  await Promise.all([one.saveScan(b, scan("late")), one.fail(b, "failed"), one.check(b, true), one.usePrevious(b),
    one.update(id, {title: "C"}), one.arrange(id, [b]), one.join(id, other), one.remove([id])]);
  await expect(one.split(id, [b], "D")).rejects.toMatchObject({kind: "failed"});
  expect(titles(await open(name))).toEqual(["B"]);
  expect(await names(one, other)).toEqual(["c"]);
});

test("arranging keeps pages that another tab added and this one hasn't seen", async () => {
  const {name, library: one} = await emptied(), two = await open(name);
  const id = await one.add("A", pictures("a", "b")), more = await one.add("B", pictures("c")), [a, b] = record(one, id).pages;
  await vi.waitFor(() => expect(two.pieces).toEqual(one.pieces));
  const joined = one.join(id, more), arranged = two.arrange(id, [b]);
  await Promise.all([joined, arranged]);
  expect(await names(one, id)).toEqual(["b", "c"]);
  await expect(one.picture(a)).rejects.toThrow();
});

test("a newer version in another tab isn't held up, and this one then says so instead of pretending", async () => {
  const {name, library} = await emptied();
  const newer = await new Promise<IDBDatabase>((done, failed) => {
    const request = indexedDB.open(name, 1000);
    request.onsuccess = () => done(request.result);
    request.onerror = () => failed(request.error);
  });
  await expect(library.add("A", pictures("a"))).rejects.toMatchObject({kind: "blocked"});
  const late = new Library(new Settings(memory()), name, "/pieces/");
  await expect(late.ready).rejects.toMatchObject({kind: "blocked"});
  expect(late.temporary).toBe(false);
  newer.close();
});

test("the first start adds the example, checked; once deleted it stays away until it is asked for", async () => {
  const name = fresh(), [library] = await Promise.all([open(name), open(name)]);
  expect(library.pieces).toMatchObject([{id: "fuer-elise", title: "Für Elise", composer: "Ludwig van Beethoven", tempo: 72}]);
  const [page, ...others] = await library.pagesOf("fuer-elise");
  expect(others).toEqual([]);
  expect(page).toMatchObject({state: "ready", checked: true, scan: null, example: {layout: {width: 1600}}});
  expect(page.example!.xml).toContain("<score-partwise");
  expect((await library.picture(page.id)).type).toBe("image/jpeg");

  await library.remove(["fuer-elise"]);
  const again = await open(name);
  expect(again.pieces).toEqual([]);
  await again.addExample();
  await again.update("fuer-elise", {tags: ["mine"]});
  await again.addExample();  // it is there: nothing is overwritten
  expect(again.pieces).toMatchObject([{id: "fuer-elise", tags: ["mine"]}]);
});

test("the example needs no backup until it is changed", async () => {
  const library = await open(fresh()), backedUp = () => isBackedUp(record(library, "fuer-elise"));
  vi.spyOn(Date, "now").mockReturnValue(Date.now() + 1000);
  expect(backedUp()).toBe(true);
  await library.update("fuer-elise", {tags: ["mine"]});
  expect(backedUp()).toBe(false);
  await library.markExported([record(library, "fuer-elise")]);
  expect(backedUp()).toBe(true);
});

test("bringing the example back leaves its page alone that was moved to another piece", async () => {
  const library = await open(fresh()), own = await library.add("Mine", pictures("a"));
  await library.join(own, "fuer-elise");
  const before = await library.pagesOf(own);
  await library.addExample();
  expect(before).toHaveLength(2);
  expect(await library.pagesOf(own)).toEqual(before);
  expect(await library.pagesOf("fuer-elise")).toHaveLength(1);
});

test("an example that can't be downloaded comes with the next start", async () => {
  const name = fresh(), offline = await open(name, undefined, "/not-there/");
  expect([offline.pieces, offline.temporary]).toEqual([[], false]);
  await expect(offline.addExample()).rejects.toThrow();
  expect(titles(await open(name))).toEqual(["Für Elise"]);
});

test.for<[string, () => void]>([
  ["there is no storage", () => vi.stubGlobal("indexedDB", undefined)],
  ["even to name the storage throws", () => forbidden("indexedDB")],
  ["Chrome blocks site data", () => { failingOpen("UnknownError"); forbidden("localStorage"); }],
  ["it may not be used", () => {
    failingOpen("SecurityError");
    vi.stubGlobal("BroadcastChannel", class { constructor() { throw new DOMException("", "SecurityError"); } });
  }],
  ["a private window refuses it", () => failingOpen("InvalidStateError")],
  ["it is full at the first start", () => onPicture(() => { throw new DOMException("", "QuotaExceededError"); })],
])("if %s, pieces last for the visit", async ([, block]) => {
  const name = fresh();
  block();
  const library = await open(name);
  expect([library.temporary, titles(library)]).toEqual([true, ["Für Elise"]]);
  const id = await library.add("A", pictures("a", "b")), [a, b] = record(library, id).pages;
  await Promise.all([library.saveScan(a, scan("1")), library.check(b, true)]);
  expect(await library.pagesOf(id)).toMatchObject([{scan: scan("1")}, {checked: true}]);
  expect(await (await library.picture(b)).text()).toBe("picture b");
  await library.remove([id]);
  expect([titles(library), library.persistent]).toEqual([["Für Elise"], null]);
});

test("persistent storage is asked for once, after the first own piece", async () => {
  const persist = vi.spyOn(navigator.storage, "persist").mockResolvedValue(false);
  const {name, library} = await emptied();
  expect([library.persistent, persist.mock.calls.length]).toEqual([null, 0]);
  await library.add("A", pictures("a"));
  await vi.waitFor(() => expect(library.persistent).toBe(false));
  await library.add("B", pictures("b"));
  vi.spyOn(navigator.storage, "persisted").mockResolvedValue(true);  // the browser changed its mind
  const again = await open(name);
  await vi.waitFor(() => expect(again.persistent).toBe(true));
  await again.add("C", pictures("c"));
  expect(persist).toHaveBeenCalledTimes(1);
});

test("an exported piece is backed up until it changes, and a change during the export counts", async () => {
  const {library} = await emptied(), id = await library.add("A", pictures("a")), [page] = record(library, id).pages;
  let time = Date.now();
  vi.spyOn(Date, "now").mockImplementation(() => time += 1000);
  const backedUp = () => isBackedUp(record(library, id)), exported = () => library.markExported([record(library, id)]);
  expect(backedUp()).toBe(false);
  await exported();
  expect(backedUp()).toBe(true);
  for (const change of [() => library.update(id, {title: "B"}), () => library.saveScan(page, scan("1")), () => library.check(page, true)]) {
    const old = record(library, id);
    await change();
    expect(backedUp()).toBe(false);
    await library.markExported([old]);
    expect(backedUp()).toBe(false);
    time -= 1e6;  // the device's clock was set back
    await exported();
    expect(backedUp()).toBe(true);
  }
});

test("corrections are stored for several pages or for none, and stay with their reading", async () => {
  const {library} = await emptied(), id = await library.add("A", pictures("a", "b")), [a, b] = record(library, id).pages;
  const edits = async () => (await library.pagesOf(id)).map(page => [page.edits, page.previousEdits]);
  await library.saveScan(a, scan("1"));
  await library.saveScan(b, scan("1"));
  vi.spyOn(Date, "now").mockReturnValue(Date.now() + 1000);
  const {changed} = record(library, id), both = (before: Edit[], after: Edit[], read = 5) => [a, b].map((page, i) => ({page, read: i ? read : 5, before, after}));
  expect(await library.saveEdits(both([], [edit(1)]))).toBe(true);
  expect(record(library, id).changed).toBeGreaterThan(changed);
  expect(await edits()).toEqual([[[edit(1)], undefined], [[edit(1)], undefined]]);

  expect(await library.saveEdits(both([edit(1)], [], 6))).toBe(false);  // the second was read again meanwhile
  expect(await library.saveEdits([{page: "gone", read: 5, before: [], after: [edit(1)]}])).toBe(false);
  expect(await edits()).toEqual([[[edit(1)], undefined], [[edit(1)], undefined]]);

  await library.saveScan(a, {...scan("2"), at: 6});
  expect((await edits())[0]).toEqual([undefined, [edit(1)]]);
  expect(await library.saveEdits([{page: a, read: 6, before: [], after: [edit(2)]}])).toBe(true);
  await library.usePrevious(a);
  expect((await edits())[0]).toEqual([[edit(1)], [edit(2)]]);
  expect(await library.saveEdits([{page: a, read: 5, before: [edit(1)], after: []}])).toBe(true);
  expect((await library.pagesOf(id))[0]).not.toHaveProperty("edits");
});

test("a corrected reading is kept when the one after it is read again", async () => {
  const {library} = await emptied(), id = await library.add("A", pictures("a")), [page] = record(library, id).pages;
  const now = async () => { const [{scan, previous, edits, previousEdits}] = await library.pagesOf(id); return [scan?.at, edits, previous?.at, previousEdits]; };
  await library.saveScan(page, {...scan("1"), at: 1});
  await library.saveEdits([{page, read: 1, before: [], after: [edit(1)]}]);
  for (const at of [2, 3]) await library.saveScan(page, {...scan("2"), at});
  expect(await now()).toEqual([3, undefined, 1, [edit(1)]]);
  await library.saveEdits([{page, read: 3, before: [], after: [edit(2)]}]);
  await library.saveScan(page, {...scan("4"), at: 4});
  expect(await now()).toEqual([4, undefined, 3, [edit(2)]]);  // the later corrections
});

test("what an app without corrections stored stays, and it can't open it any more", async () => {
  const name = fresh(), request = indexedDB.open(name, 1);
  request.onupgradeneeded = () => {
    for (const store of ["pieces", "pages", "drafts", "marks"]) request.result.createObjectStore(store, {keyPath: "id"});
    request.result.createObjectStore("pictures", {keyPath: "page"});
    request.transaction!.objectStore("marks").put({id: "kept"});
  };
  await new Promise<void>(done => { request.onsuccess = () => { request.result.close(); done(); }; });
  await open(name);
  const outcome = (request: IDBOpenDBRequest) => new Promise(done => {
    request.onsuccess = () => {
      const marks = request.result.transaction("marks").objectStore("marks").getAllKeys();
      marks.onsuccess = () => { request.result.close(); done(marks.result); };
    };
    request.onerror = () => done(request.error!.name);
  });
  expect(await outcome(indexedDB.open(name))).toContain("kept");
  expect(await outcome(indexedDB.open(name, 1))).toBe("VersionError");
});

test("two tabs can't take away each other's corrections, and the example can be corrected too", async () => {
  const name = fresh(), one = await open(name), two = await open(name), [page] = record(one, "fuer-elise").pages;
  vi.spyOn(Date, "now").mockReturnValue(Date.now() + 1000);
  const save = (library: Library, after: Edit[]) => library.saveEdits([{page, read: null, before: [], after}]);
  expect([await save(one, [edit(1)]), await save(two, [edit(2)])]).toEqual([true, false]);
  expect((await two.pagesOf("fuer-elise"))[0].edits).toEqual([edit(1)]);
  expect(isBackedUp(record(one, "fuer-elise"))).toBe(false);
});
