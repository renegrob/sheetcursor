import {expect, test} from "vitest";
import {Settings} from "./settings.svelte.ts";

function memory(entry?: string): Storage {
  const items = new Map(entry === undefined ? [] : [["sheetcursor-settings", entry]]);
  return {getItem: (key: string) => items.get(key) ?? null, setItem: (key: string, value: string) => void items.set(key, value)} as Storage;
}

test("settings survive a new Settings, and saving a piece keeps its other values", () => {
  const storage = memory(), first = new Settings(storage);
  expect([first.language, first.names, first.order, first.welcomed, first.forPiece("a")]).toEqual(["auto", "auto", "repeats", false, {}]);
  first.language = "de";
  first.names = "solfege";
  first.order = "printed";
  first.welcomed = true;
  first.savePiece("a", {tempo: 60, pedal: false});
  first.savePiece("a", {pedalRule: "bar"});
  const second = new Settings(storage);
  expect([second.language, second.names, second.order, second.welcomed]).toEqual(["de", "solfege", "printed", true]);
  expect(second.forPiece("a")).toEqual({tempo: 60, pedal: false, pedalRule: "bar"});
  expect(second.forPiece("b")).toEqual({});
});

test("what the app does while the user plays along is kept, and damaged values count as missing", () => {
  const storage = memory(), first = new Settings(storage);
  expect([first.others, first.ownSound, first.ownNames]).toEqual([true, false, false]);
  first.others = false;
  first.ownSound = true;
  first.ownNames = true;
  const second = new Settings(storage);
  expect([second.others, second.ownSound, second.ownNames]).toEqual([false, true, true]);
  const damaged = new Settings(memory(JSON.stringify({others: "no", ownSound: 1, ownNames: 1})));
  expect([damaged.others, damaged.ownSound, damaged.ownNames]).toEqual([true, false, false]);
});

test("two tabs take over each other's changes and erase none", () => {
  const storage = memory(), here = new Settings(storage), there = new Settings(storage);
  there.savePiece("a", {tempo: 60});
  there.language = "de";
  here.savePiece("a", {pedal: false});
  here.savePiece("b", {tempo: 90});
  expect(there.forPiece("a")).toEqual({tempo: 60, pedal: false});
  there.removePiece("a");
  expect(here.language).toBe("de");
  expect([here.forPiece("a"), here.forPiece("b")]).toEqual([{}, {tempo: 90}]);
  here.names = "german";
  window.dispatchEvent(new StorageEvent("storage"));  // the browser tells the other tab
  expect(there.names).toBe("german");
});

test("values that find no room last for the visit", () => {
  const storage = memory(JSON.stringify({language: "de"})), settings = new Settings(storage);
  storage.setItem = () => { throw new DOMException("", "QuotaExceededError"); };
  settings.language = "fr";
  settings.savePiece("a", {tempo: 90});
  expect([settings.language, settings.forPiece("a")]).toEqual(["fr", {tempo: 90}]);
});

test("a damaged entry counts as missing", () => {
  for (const entry of ["{oh", "null", "7"]) expect(new Settings(memory(entry)).order).toBe("repeats");
  const settings = new Settings(memory(JSON.stringify({
    language: "xx", names: "german", playingOrder: 3, pieces: {a: {tempo: "fast", pedal: true, pedalRule: "never"}, b: null, c: {tempo: 0}, d: {tempo: -60},
      e: {instrument: "tuba", sounds: {piano: "crunch", guitar: "crunch", tuba: "clean"}}, f: {instrument: "guitar", sounds: 7}},
  })));
  expect([settings.language, settings.names, settings.order]).toEqual(["auto", "german", "repeats"]);
  expect(["a", "b", "c", "d"].map(id => settings.forPiece(id))).toEqual([{pedal: true}, {}, {}, {}]);
  expect([settings.forPiece("e"), settings.forPiece("f")]).toEqual([{sounds: {guitar: "crunch"}}, {instrument: "guitar"}]);
});

test("with a storage that throws, values last for the visit", () => {
  const blocked = () => { throw new DOMException("blocked", "SecurityError"); };
  const settings = new Settings({getItem: blocked, setItem: blocked} as unknown as Storage);
  settings.language = "fr";
  settings.savePiece("a", {tempo: 90});
  expect(settings.language).toBe("fr");
  expect(settings.forPiece("a")).toEqual({tempo: 90});
});

test("repeats are played also where an older version stored its default with other settings", () => {
  const storage = memory(JSON.stringify({language: "de", order: "printed"})), settings = new Settings(storage);
  expect([settings.language, settings.order]).toEqual(["de", "repeats"]);
  settings.order = "printed";
  expect(new Settings(storage).order).toBe("printed");
});
