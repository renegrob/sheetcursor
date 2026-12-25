import {tick} from "svelte";
import {expect, onTestFinished, test, vi} from "vitest";
import {mounted} from "../../tests/mounted.ts";
import {Settings} from "../settings/settings.svelte.ts";
import {exportPieces} from "./backup.ts";
import ImportDialog from "./ImportDialog.svelte";
import {Library} from "./library.svelte.ts";
import {EXAMPLE} from "./types.ts";

async function fresh() {
  const name = `test-${crypto.randomUUID()}`, library = new Library(new Settings({getItem: () => null, setItem: () => {}} as unknown as Storage), name, "/pieces/");
  onTestFinished(() => void indexedDB.deleteDatabase(name));
  await library.ready;
  return library;
}
/** Chooses the file, and returns the ticks once it is read. */
async function choose(library: Library, file: Blob) {
  const done = vi.fn(), target = mounted(ImportDialog, {library, onimported: done}), files = new DataTransfer();
  await tick();
  files.items.add(new File([file], "backup.zip"));
  const input = target.querySelector<HTMLInputElement>("input[type=file]")!;
  input.files = files.files;
  input.dispatchEvent(new Event("change", {bubbles: true}));
  await vi.waitFor(() => expect(target.querySelector("[type=checkbox]")).not.toBeNull());
  await tick();
  return {target, done, ticks: [...target.querySelectorAll<HTMLInputElement>("[type=checkbox]")].map(box => box.checked)};
}

test("an example with own pages comes to a new device, where only the plain one is, and the plain one isn't doubled", async () => {
  const old = await fresh(), plain = await exportPieces(old, [EXAMPLE]);
  await old.join(EXAMPLE, await old.add("Mine", [{name: "own", picture: new Blob(["own picture"]), thumbnail: new Blob(["small"])}]));
  const file = await exportPieces(old, [EXAMPLE]), library = await fresh();
  expect((await choose(library, plain)).ticks).toEqual([false]);
  expect((await choose(old, file)).ticks).toEqual([false]);  // the pages are there

  const {target, done, ticks} = await choose(library, file);
  expect(ticks).toEqual([true]);
  target.querySelector<HTMLButtonElement>("button.main")!.click();
  await vi.waitFor(() => expect(done).toHaveBeenCalledWith(1));
  const added = library.pieces.find(({pages}) => pages.length === 2)!;
  expect((await library.pagesOf(added.id))[1].name).toBe("own");
  expect(await (await library.picture(added.pages[1])).text()).toBe("own picture");
  expect((await choose(library, file)).ticks).toEqual([false]);  // now they are there

  const own = (await old.pagesOf(EXAMPLE)).filter(({name}) => name === "own").map(({id}) => id);
  await old.arrange(EXAMPLE, own);
  expect((await choose(await fresh(), await exportPieces(old, [EXAMPLE]))).ticks).toEqual([true]);  // as many pages as the plain one
});
