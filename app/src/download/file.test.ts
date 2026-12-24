import {expect, onTestFinished, test} from "vitest";
import {scans} from "../../tests/scans.ts";
import {Library} from "../library/library.svelte.ts";
import {Settings} from "../settings/settings.svelte.ts";
import {fileName, fileOf} from "./file.ts";

test.each([
  ["Für Elise", "Für Elise.mid"], [`  A/B\\C: "D" <E>|F?*\n`, "A B C D E F.mid"], ["..hidden. .", "hidden.mid"], ["con", "con_.mid"],
  ["COM1.a", "COM1.a_.mid"], ["?", "SheetCursor.mid"], ["夜".repeat(100), `${"夜".repeat(66)}.mid`],
])("%s is saved as %s", (title, name) => expect(fileName(title, "mid")).toBe(name));

test("a piece's files have the pages that are read, with its tempo and pedal, and don't count as a change", async () => {
  const name = `test-${crypto.randomUUID()}`, settings = new Settings({getItem: () => null, setItem: () => {}} as unknown as Storage);
  onTestFinished(() => void indexedDB.deleteDatabase(name));
  const library = new Library(settings, name, "/pieces/");
  await library.ready;
  const picture = new Blob(["x"]), again = `<barline location="right"><repeat direction="backward"/></barline>`;
  const xml = scans.mayer.xml.replace(/(<\/measure>\s*<\/part>)/, `${again}$1`);
  await library.join("fuer-elise", await library.add("New", ["read", "not read"].map(name => ({name, picture, thumbnail: picture}))));
  await library.saveScan((await library.pagesOf("fuer-elise"))[1].id, {homr: "1", raw: {...scans.mayer, xml}, at: 5});
  const before = library.pieces;

  const file = await fileOf(library, settings, "fuer-elise", "musicxml"), text = await file.text();
  expect([file.name, file.type]).toEqual(["Für Elise.musicxml", "application/vnd.recordare.musicxml+xml"]);
  expect(text.match(/<measure /g)).toHaveLength(23 + 25);
  expect([text.includes(`tempo="72"`), text.includes("<pedal ")]).toEqual([true, true]);
  settings.savePiece("fuer-elise", {tempo: 60, pedal: false});
  const changed = await (await fileOf(library, settings, "fuer-elise", "musicxml")).text();
  expect([changed.includes(`tempo="60"`), changed.includes("<pedal ")]).toEqual([true, false]);

  const midi = await fileOf(library, settings, "fuer-elise", "midi");
  expect([midi.name, midi.type, await midi.slice(0, 4).text()]).toEqual(["Für Elise.mid", "audio/midi", "MThd"]);
  settings.order = "repeats";
  expect((await fileOf(library, settings, "fuer-elise", "midi")).size).toBeGreaterThan(1.9 * midi.size);
  expect(library.pieces).toBe(before);
});
