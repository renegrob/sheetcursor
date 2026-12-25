import {flushSync} from "svelte";
import {afterEach, beforeEach, expect, test, vi} from "vitest";
import {measure} from "../../tests/pieces.ts";
import {isBusy} from "../busy.ts";
import type {Midi, MidiState} from "../midi/midi.svelte.ts";
import type {KeyEvent} from "../midi/messages.ts";
import {Practice, type Piece} from "../practice/practice.svelte.ts";
import type {Output} from "../player/audio.ts";
import type {Sound} from "../player/plan.ts";
import {Settings} from "../settings/settings.svelte.ts";
import {PlayAlong} from "./along.svelte.ts";

const KEYS: Record<string, number> = {C2: 36, C3: 48, G3: 55, C4: 60, D4: 62, E4: 64, F4: 65, G4: 67};

/** Bars of 4/4 with a right and a left hand, and a voice if given, each as for measure(). */
function made(id: string, bars: [string, string?, string?][], repeat = false): Piece["pages"][number] {
  const piano = bars.map(([right, left = "-:4"]) => measure({notes: right}, {staff: 2, notes: left}).replace("<divisions>", "<staves>2</staves><divisions>")).join("");
  const voice = bars.some(([, , voice]) => voice) ? `<part id="P2">${bars.map(([, , voice = "-:4"]) => measure({notes: voice})).join("")}</part>` : "";
  const xml = `<score-partwise><part id="P1">${repeat ? piano.replace(/<\/measure>$/, `<barline><repeat direction="backward"/></barline></measure>`) : piano}</part>${voice}</score-partwise>`;
  return {id, picture: "", xml, layout: {width: 1000, height: 1000, systems: [{top: 0, bottom: 1, bars: bars.map((_, i) => i / bars.length).concat(1)}]}};
}

class Keyboard {
  state: MidiState = "off";
  pedal = false;
  #heard?: (event: KeyEvent) => void;
  async start() { this.state = "ready"; }
  close() { this.state = "off"; }
  listen(heard: (event: KeyEvent) => void) { this.#heard = heard; return () => { this.#heard = undefined; }; }
  press(...names: string[]) { for (const name of names) this.#heard?.({kind: "down", midi: KEYS[name], time: 0}); flushSync(); }
  release(...names: string[]) { for (const name of names) this.#heard?.({kind: "up", midi: KEYS[name], time: 0}); flushSync(); }
  step(down: boolean) { this.pedal = down; this.#heard?.({kind: "pedal", down, time: 0}); flushSync(); }
  /** One after the other, each let go before the next. */
  play(...names: string[]) { for (const name of names) { this.press(name); this.release(name); } }
}

/** Writes down what sounds, and when it was planned for, in seconds from then. */
class Paper {
  did: (string | number)[][] = [];
  now() { return 0; }
  ready = async () => {};
  idle() { this.did.push(["idle"]); }
  note({midi}: Sound, at: number) { this.did.push([midi, Number(at.toFixed(3))]); }
  press(midi: number) { this.did.push(["press", midi]); }
  release(midi: number) { this.did.push(["release", midi]); }
  drop() { this.did.push(["drop"]); }
  /** Since the last time. */
  async heard() {
    await new Promise(done => setTimeout(done));
    return this.did.splice(0);
  }
}

const open: PlayAlong[] = [];
function playing(pages: Piece["pages"], {hands = "both" as Practice["hands"], checked = true, gaps = [] as Piece["gaps"]} = {}) {
  const settings = new Settings({getItem: () => null, setItem: () => {}} as unknown as Storage);
  const p = new Practice({id: "made-up", title: "Made up", tempo: 60, pages, gaps}, settings), keys = new Keyboard(), out = new Paper();
  p.hands = hands;
  const along = new PlayAlong(p, keys as unknown as Midi, out as unknown as Output, settings, () => checked);
  open.push(along);
  along.on = true;
  flushSync();
  /** The bar and the quarter in it, both from 0. */
  const at = () => [p.step!.bar, (p.step!.from - p.timeline.bars[p.step!.bar].start) / 10080];
  return {p, keys, along, at, out, settings};
}
beforeEach(() => { vi.stubGlobal("navigator", {requestMIDIAccess: () => {}, wakeLock: {request: async () => ({release: async () => {}})}}); });
afterEach(() => {
  for (const along of open.splice(0)) along.close();
  vi.unstubAllGlobals();
});

test("the right keys lead to the next step, and wrong ones don't", () => {
  const {keys, along, at} = playing([made("1", [["C4:1 D4:1 E4:2", "C3:4"]])]);
  keys.press("C4");
  expect([at(), [...along.played!.right]]).toEqual([[0, 0], [60]]);
  keys.press("C3");
  expect(at()).toEqual([0, 1]);
  keys.press("E4", "D4");
  expect([at(), along.played!.wrong]).toEqual([[0, 1], [64]]);
  keys.release("E4");
  expect([at(), along.played!.wrong]).toEqual([[0, 2], []]);
});

test("steps where the chosen hand has nothing to play are passed, and pauses too", () => {
  const {p, keys, at} = playing([made("1", [["C4:1 -:1 D4:1 -:1", "C3:4", "G4:1 G4:3"], ["-:4", "C3:4"], ["E4:4"]])], {hands: "right"});
  p.voice = true;
  flushSync();
  keys.play("C4");
  expect(at()).toEqual([0, 2]);
  keys.play("D4");
  expect(at()).toEqual([2, 0]);
  p.voice = false;
  p.select(1);  // a pause: the next notes are what is played there
  flushSync();
  expect(p.step!.struck).toEqual([]);
  keys.press("D4");
  expect(at()).toEqual([2, 0]);
});

test("a loop goes around, also one with a single step, which has to be played anew", () => {
  const {p, keys, along, at} = playing([made("1", [["C4:4"], ["D4:4"], ["E4:4"]])]);
  p.loop = {from: 0, to: 1};
  keys.play("C4", "D4");
  expect(at()).toEqual([0, 0]);
  p.loop = {from: 0, to: 0};
  flushSync();
  keys.press("C4");
  expect([at(), [...along.played!.right]]).toEqual([[0, 0], []]);
});

test("repeats are followed, unless it goes as printed", () => {
  const {p, keys, at} = playing([made("1", [["C4:4"], ["D4:4"]], true), made("2", [["E4:4"]])]);
  keys.play("C4", "D4");
  expect([at(), p.step!.pass]).toEqual([[0, 0], 1]);
  keys.play("C4", "D4");
  expect(at()).toEqual([2, 0]);
});

test("at the end it says so and stays", () => {
  const {keys, along, at} = playing([made("1", [["C4:4"]])]);
  expect(along.message).toBe(null);
  keys.play("C4", "D4");
  expect([at(), along.message?.text]).toEqual([[0, 0], "You have reached the end."]);
});

test("before a page that isn't ready it stops, and goes on once that has joined", () => {
  const [one, two, three] = [made("1", [["C4:4"]]), made("2", [["D4:4"]]), made("3", [["E4:4"]])];
  const {p, keys, along, at} = playing([one, three], {gaps: [{id: "2", number: 2, before: 1}]});
  keys.play("C4");
  expect([at(), along.message?.values]).toEqual([[0, 0], {page: 2}]);
  p.setPages([one, two, three]);
  flushSync();
  expect(along.message).toBe(null);
  keys.press("D4");
  expect(at()).toEqual([2, 0]);
});

test("another hand begins the step anew, and a page that joins before it doesn't", () => {
  const [one, two] = [made("1", [["C4:4"]]), made("2", [["D4:4", "C3:4"]])];
  const {p, keys, along} = playing([two], {gaps: [{id: "1", number: 1, before: 0}]});
  keys.press("D4");
  p.setPages([one, two]);
  flushSync();
  expect([...along.played!.right]).toEqual([62]);
  p.hands = "left";
  flushSync();
  expect([...along.played!.right]).toEqual([]);
});

test("while the app plays nothing is checked", () => {
  const {p, keys, along, at} = playing([made("1", [["C4:4"], ["D4:4"]])]);
  p.playing = true;
  flushSync();
  keys.press("C4");
  expect([at(), along.played]).toEqual([[0, 0], null]);
  p.playing = false;
  flushSync();
  keys.play("C4");
  expect(at()).toEqual([1, 0]);
});

test("correcting, hiding the piano and another instrument switch it off, and the reload may come again", () => {
  for (const change of [(p: Practice) => { p.correcting = true; }, (p: Practice) => { p.instrumentShown = false; }, (p: Practice) => p.setInstrument("guitar")]) {
    const {p, keys, along} = playing([made("1", [["C4:4"]])]);
    expect([along.on, isBusy(), keys.state]).toEqual([true, true, "ready"]);
    change(p);
    flushSync();
    expect([along.on, isBusy(), keys.state, along.played, along.message]).toEqual([false, false, "off", null, null]);
  }
});

test("it says what is missing", () => {
  const {keys, along} = playing([made("1", [["C4:4"]])]);
  const text = (state: MidiState) => { keys.state = state; return along.message?.text; };
  expect([text("asking"), text("refused"), text("none"), text("ready")].map(text => text?.slice(0, 20)))
    .toEqual(["Allow the access to ", "The browser doesn't ", "No MIDI keyboard fou", undefined]);
});

test("on a page that nobody has checked it says from the start that a wrong key may be right", () => {
  const {along} = playing([made("1", [["C4:4"]])], {checked: false});
  expect(along.message?.text).toMatch(/^This page isn't checked yet/);
});

test("the app plays the other hand from the user's step to the next one, and drops what is left if the user is faster", async () => {
  const {p, keys, out, settings} = playing([made("1", [["C4:2 D4:2", "C3:1 C2:1 G3:2", "E4:1 F4:3"], ["E4:4", "C3:4"]])], {hands: "right"});
  expect(await out.heard()).toEqual([]);
  keys.play("C4");
  expect(await out.heard()).toEqual([[48, 0], [36, 1]]);
  p.voice = true;
  flushSync();
  keys.play("D4");
  expect(await out.heard()).toEqual([["drop"], [55, 0]]);
  p.select(0);
  flushSync();
  expect(await out.heard()).toEqual([["drop"]]);  // the user went elsewhere
  settings.others = false;
  flushSync();
  keys.play("C4");
  expect(await out.heard()).toEqual([[64, 0], [65, 1]]);  // the voice has a button of its own
});

test("with both hands only a voice that is shown is played, and at the end of the piece all that is left", async () => {
  const {p, keys, out} = playing([made("1", [["C4:4", "C3:4", "E4:1 F4:3"]])]);
  keys.press("C4", "C3");
  expect(await out.heard()).toEqual([]);
  keys.release("C4", "C3");
  p.voice = true;
  p.hands = "right";
  flushSync();
  await out.heard();
  keys.press("C4");
  expect(await out.heard()).toEqual([[48, 0], [64, 0], [65, 1]]);
});

test("the user's own keys sound only if that is chosen, and the pedal holds them", async () => {
  const {keys, along, out, settings} = playing([made("1", [["E4:4"]])]);
  keys.play("C4");
  expect(await out.heard()).toEqual([]);
  settings.ownSound = true;
  keys.play("C4");
  expect(await out.heard()).toEqual([["press", 60], ["release", 60]]);
  keys.step(true);
  keys.play("C4", "D4");
  keys.press("D4");
  expect(await out.heard()).toEqual([["press", 60], ["press", 62], ["press", 62]]);
  keys.step(false);
  expect(await out.heard()).toEqual([["release", 60]]);
  along.on = false;
  expect(await out.heard()).toEqual([["release", 62], ["idle"]]);
});

test("what the app still has to play goes when it no longer fits", async () => {
  for (const change of [(p: Practice, _: Settings) => { p.tempo = 90; }, (p: Practice) => { p.loop = {from: 0, to: 0}; }, (_: Practice, settings: Settings) => { settings.others = false; }]) {
    const {p, keys, out, settings} = playing([made("1", [["C4:4", "C3:4"], ["-:4", "C2:4"], ["D4:4"]])], {hands: "right"});
    keys.play("C4");
    expect(await out.heard()).toEqual([[48, 0], [36, 4]]);
    change(p, settings);
    flushSync();
    expect(await out.heard()).toEqual([["drop"]]);
  }
});

test("a loop where the user has nothing to play says so, and the app doesn't go around in it", async () => {
  const {p, keys, along, at, out} = playing([made("1", [["C4:4", "C3:4"], ["-:4", "C2:4"]])], {hands: "right"});
  p.loop = {from: 1, to: 1};
  p.select(0);
  flushSync();
  keys.play("C4");
  expect([at(), along.message?.text, await out.heard()]).toEqual([[0, 0], "In the repeated passage there is nothing for you to play.", []]);
});

test("a key on a pause that nothing follows says that this is the end", () => {
  const {p, keys, along} = playing([made("1", [["C4:4"], ["-:4"]])]);
  p.select(p.steps.length - 1);
  flushSync();
  expect([p.step!.struck, along.message]).toEqual([[], null]);
  keys.press("C4");
  expect(along.message?.text).toBe("You have reached the end.");
});

test("switched off while the piece is playing, it leaves the player's sound alone", async () => {
  const {p, along, out} = playing([made("1", [["C4:4"]])]);
  p.playing = true;
  flushSync();
  along.on = false;
  expect(await out.heard()).toEqual([]);
});

test("while the notes are corrected it can't be switched on", () => {
  const {p, along, keys} = playing([made("1", [["C4:4"]])]);
  along.on = false;
  p.correcting = true;
  along.on = true;
  expect([along.on, keys.state]).toEqual([false, "off"]);
});

test("without sound it goes on in silence, and keys that waited long for it don't sound all at once", async () => {
  const {keys, at, out, settings} = playing([made("1", [["C4:1 D4:1 E4:2", "C3:4"]])], {hands: "right"});
  settings.ownSound = true;
  out.ready = async () => { throw new Error("no sound"); };
  keys.play("C4");
  expect([at(), await out.heard()]).toEqual([[0, 1], []]);
  out.ready = () => new Promise(done => setTimeout(done, 300));
  keys.play("D4");
  keys.press("E4");
  await new Promise(done => setTimeout(done, 1500));
  expect((await out.heard()).filter(([what]) => what === "press")).toEqual([["press", 64]]);
});

test("the keys that were down together at the last press are known until the next one, also while the piece is playing", () => {
  const {p, keys, along} = playing([made("1", [["C4:4"]])]);
  keys.press("G4", "C4");
  keys.release("G4", "C4");
  expect(along.pressed).toEqual([60, 67]);
  p.playing = true;
  flushSync();
  keys.press("D4");
  expect(along.pressed).toEqual([62]);
  along.on = false;
  expect(along.pressed).toEqual([]);
});
