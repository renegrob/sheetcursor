import {expect, onTestFinished, test, vi} from "vitest";
import {Library} from "../library/library.svelte.ts";
import {Settings} from "../settings/settings.svelte.ts";
import type {NewPage} from "./adding.svelte.ts";
import {discardDraft, Draft, waitingDraft} from "./draft.ts";

async function open(name: string) {
  const library = new Library(new Settings({getItem: () => null, setItem: () => {}} as unknown as Storage), name, "/pieces/");
  await library.ready;
  return library;
}
/** The library, and one that another tab has of the same. */
async function tabs() {
  const name = `test-${crypto.randomUUID()}`;
  onTestFinished(() => { vi.restoreAllMocks(); indexedDB.deleteDatabase(name); });
  return [await open(name), await open(name)];
}
const page = (id: string): NewPage & {picture: object} => ({id, name: `${id}.jpg`, camera: false, thumbnail: "", pdf: null,
  picture: {name: `${id}.jpg`, picture: new Blob([`picture ${id}`]), thumbnail: new Blob([`small ${id}`]), verdict: "good"}});

/** Pages that were chosen before the tab was closed. The lock goes with a tab, and here with `end`. */
async function left(library: Library, title: string, ...ids: string[]) {
  const request = navigator.locks.request.bind(navigator.locks);
  let end = () => {};
  vi.spyOn(navigator.locks, "request").mockImplementationOnce(((name: string, options: LockOptions, work: LockGrantedCallback<unknown>) =>
    request(name, options, lock => { void work(lock); return new Promise<void>(done => { end = done; }); })) as typeof request);
  const draft = new Draft(library);
  draft.save(title, ids.map(page));
  const id = await draft.settled();
  return {draft, id, end: async () => { end(); await vi.waitFor(async () => expect((await navigator.locks.query()).held!.some(({name}) => name!.includes(id))).toBe(false)); }};
}

test("pages wait in the order they had, and only once the tab that had them is gone", async () => {
  const [here, there] = await tabs(), {draft, id, end} = await left(here, "Walz", "a", "b", "c");
  draft.save("Waltz", ["c", "a"].map(page));
  await draft.settled();
  expect(await waitingDraft(there)).toBeNull();
  expect(await new Draft(there).open(id)).toBeNull();
  await end();
  expect(await waitingDraft(there)).toMatchObject({id, title: "Waltz", pages: [{id: "c"}, {id: "a"}]});

  const found = (await new Draft(there).open(id))!;
  expect([found.title, found.pages.map(({picture}) => [picture.name, picture.verdict])]).toEqual(["Waltz", [["c.jpg", "good"], ["a.jpg", "good"]]]);
  expect(await found.pages[0].picture.picture.text()).toBe("picture c");
  expect(await waitingDraft(here)).toBeNull();  // it is open there
  await expect(here.picture("b")).rejects.toThrow();  // nothing is left of the removed page
});

test("adding takes the pages out of the draft in the same step, or leaves all as it was", async () => {
  const [library] = await tabs(), {id, draft, end} = await left(library, "Waltz", "a", "b");
  const pages = ["b", "a"].map(id => ({id, ...page(id).picture!}));
  const put = IDBObjectStore.prototype.put;
  const spy = vi.spyOn(IDBObjectStore.prototype, "put").mockImplementation(function(this: IDBObjectStore, value: unknown) {
    if (this.name === "pages") throw new DOMException("", "QuotaExceededError");
    return put.call(this, value);
  });
  await expect(library.add("Waltz", pages, id)).rejects.toMatchObject({kind: "full"});
  spy.mockRestore();
  expect((await library.drafts())[0].pages).toHaveLength(2);

  const piece = await library.add("Waltz", pages, id);
  expect(await library.drafts()).toEqual([]);
  expect((await library.pagesOf(piece)).map(({name}) => name)).toEqual(["b.jpg", "a.jpg"]);
  draft.save("", []);  // the window is empty now
  await draft.settled();
  await end();
  expect(await (await library.picture("a")).text()).toBe("picture a");
  expect(await waitingDraft(library)).toBeNull();
});

test("a draft is gone with its pictures once it is discarded, in the window or later", async () => {
  const [library, other] = await tabs(), first = await left(library, "A", "a");
  first.draft.save("", []);
  expect(await first.draft.settled()).toBe("");
  const second = await left(library, "B", "b");
  await discardDraft(other, second.id);  // still open here
  expect(await library.drafts()).toHaveLength(1);
  await second.end();
  await discardDraft(other, second.id);
  expect(await library.drafts()).toEqual([]);
  for (const id of ["a", "b"]) await expect(library.picture(id)).rejects.toThrow();
});

test("without space or storage nothing is kept, and nothing else changes", async () => {
  const [library] = await tabs();
  vi.spyOn(console, "warn").mockImplementation(() => {});
  const put = vi.spyOn(IDBObjectStore.prototype, "put").mockImplementation(() => { throw new DOMException("", "QuotaExceededError"); });
  const {draft} = await left(library, "A", "a");
  expect(await library.drafts()).toEqual([]);
  put.mockRestore();
  draft.save("A", ["a", "b"].map(page));  // there is space again
  await draft.settled();
  expect((await library.drafts())[0].pages).toHaveLength(2);

  vi.spyOn(IDBFactory.prototype, "open").mockImplementation(() => { throw new DOMException("", "SecurityError"); });
  const temporary = await open("none"), nothing = new Draft(temporary);
  nothing.save("A", [page("a")]);
  await nothing.settled();
  expect(await temporary.drafts()).toEqual([]);
});
