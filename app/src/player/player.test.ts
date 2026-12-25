import {flushSync} from "svelte";
import {afterEach, beforeEach, expect, test, vi} from "vitest";
import {isBusy} from "../busy.ts";
import {Practice, type Hands, type Piece} from "../practice/practice.svelte.ts";
import {Settings} from "../settings/settings.svelte.ts";
import type {Output} from "./audio.ts";
import type {Sound} from "./plan.ts";
import {Player} from "./player.svelte.ts";

// Made-up music in 4/4: for each bar the quarters on which each hand plays, all of them quarter notes.
interface Bar { R?: number[]; L?: number[]; repeat?: boolean; grace?: boolean }  // grace: before the first note
const graced = "<note><grace/><pitch><step>D</step><octave>5</octave></pitch><staff>1</staff></note>";
const usual: Bar = {R: [0, 1], L: [0, 2]};  // both hands: a step on quarters 0, 1 and 2

function made(id: string, ...bars: Bar[]): Piece["pages"][number] {
  const hand = (quarters: number[] = [], staff: number) => [0, 1, 2, 3].map(q =>
    `<note>${quarters.includes(q) ? `<pitch><step>C</step><octave>${6 - staff}</octave></pitch>` : "<rest/>"}` +
    `<duration>1</duration><staff>${staff}</staff></note>`).join("");
  const xml = `<score-partwise><part id="P1">${bars.map(b => "<measure><attributes><divisions>1</divisions><staves>2</staves></attributes>" +
    `${b.grace ? graced : ""}${hand(b.R, 1)}<backup><duration>4</duration></backup>${hand(b.L, 2)}` +
    `${b.repeat ? `<barline><repeat direction="backward"/></barline>` : ""}</measure>`).join("")}</part></score-partwise>`;
  const layout = {width: 1000, height: 1000, systems: [{top: 0, bottom: 1, bars: bars.map((_, i) => i / bars.length).concat(1)}]};
  return {id, picture: "", xml, layout};
}
function practice(...bars: Bar[]) { return withPages([made("1", ...bars)]); }
function withPages(pages: Piece["pages"], gaps: Piece["gaps"] = []) {
  const p = new Practice({id: "made-up", title: "Made up", tempo: 60, pages, gaps},
    new Settings({getItem: () => null, setItem: () => {}} as unknown as Storage));
  p.pedal = false;
  return p;
}

/** Writes down what is planned. */
class Paper implements Output {
  notes: {at: number; length: number; midi: number}[] = [];
  clicks: number[] = [];
  volumes: boolean[][] = [];
  stretched: number[][] = [];
  silenced = 0;
  resting = false;  // nothing more is coming
  closed = false;
  constructor(private answer: () => Promise<void> = async () => {}) {}
  sounds: string[] = [];
  loads = 0;
  there = true;  // whether the recordings can be loaded
  use(sound: string) { this.sounds.push(sound); }
  async load() { this.loads++; return this.there; }
  ready() { this.resting = false; return this.answer(); }
  now() { return performance.now() / 1000; }
  note(s: Sound, at: number) { this.notes.push({at, length: s.until - s.at, midi: s.midi}); }
  click(_first: boolean, at: number) { this.clicks.push(at); }
  volume(notes: boolean, clicks: boolean) { this.volumes.push([notes, clicks]); }
  stretch(from: number, factor: number) { this.stretched.push([from - this.notes[0].at, factor]); }
  cut(at: number) { for (const note of this.notes) note.length = Math.min(note.length, Math.max(0, at - note.at)); }
  silence() { this.silenced++; }
  idle() { this.resting = true; }
  close() { this.closed = true; }
  /** When there was something to hear, in seconds after the first note. */
  get times() { return [...new Set(this.notes.map(n => Math.round((n.at - this.notes[0].at) * 1000) / 1000))]; }
}

const players: Player[] = [];
function player(p: Practice, out = new Paper()) {
  const player = new Player(p, out);
  players.push(player);
  return {p, out, player};
}
const wait = (seconds: number) => vi.advanceTimersByTimeAsync(seconds * 1000);

beforeEach(() => { vi.useFakeTimers({toFake: ["setTimeout", "clearTimeout", "performance"]}); });
afterEach(() => {
  for (const player of players.splice(0)) player.close();
  vi.unstubAllGlobals();
  vi.useRealTimers();
});

test("while correcting, repeats are played too, and once paused the steps go along the page", async () => {
  const {p, out, player: playing} = player(practice(usual, {...usual, repeat: true}, usual));
  p.order = "repeats";
  p.correcting = true;
  expect(p.steps.length).toBe(9);
  await playing.play();
  await wait(13);
  expect([out.times, p.step!.bar, p.step!.pass]).toEqual([[0, 1, 2, 4, 5, 6, 8, 9, 10, 12, 13], 1, 1]);
  playing.pause();
  expect([p.steps.length, p.step!.bar, p.step!.pass]).toEqual([9, 1, 0]);
});

test("200 steps don't drift, although each timer comes 20 ms late", async () => {
  const onTime = setTimeout;
  vi.stubGlobal("setTimeout", (f: () => void, ms: number) => onTime(f, ms + 20));
  const {p, out, player: playing} = player(practice(...Array(67).fill(usual)));
  p.tempo = 97;
  await playing.play();
  await wait(67 * 4 * 60 / 97 + 1);
  expect(p.steps.length).toBe(201);
  const last = p.steps[200].at / 10080 * 60 / 97;
  expect(Math.abs(out.notes.at(-1)!.at - out.notes[0].at - last)).toBeLessThan(0.001);
  expect(playing.playing).toBe(false);
});

test("notes are planned ahead, and the band moves with them", async () => {
  const {p, out, player: playing} = player(practice(usual, usual));
  await playing.play();
  expect(out.notes[0].at - out.now()).toBeCloseTo(0.06);
  await wait(0.9);
  expect([p.index, out.times]).toEqual([0, [0]]);
  await wait(0.2);
  expect([p.index, out.times]).toEqual([1, [0, 1]]);
});

test("the band stands on the pauses while it plays, also in a bar without notes, and stepping leaves them out", async () => {
  const {p, player: playing} = player(practice(usual, {}, usual)), seen = () => [p.here?.bar, p.here?.struck.length, p.place?.step];
  await playing.play();
  await wait(2.5);
  expect(seen()).toEqual([0, 1, 3]);
  await wait(1);
  expect([...seen(), p.index]).toEqual([0, 0, null, 2]);
  expect(p.here!.x).toBeGreaterThan(p.step!.x);
  await wait(1);
  expect(seen()).toEqual([1, 0, null]);
  playing.pause();
  expect(seen()).toEqual([0, 1, 3]);
  p.forward();
  expect(seen()).toEqual([2, 2, 1]);
});

test("pausing silences once and plans nothing more; playing goes on from the same step", async () => {
  const {p, out, player: playing} = player(practice(usual, usual));
  await playing.play();
  await wait(1.5);
  playing.pause();
  playing.pause();
  await wait(10);
  expect([playing.playing, out.silenced, p.index, out.times]).toEqual([false, 1, 1, [0, 1]]);
  out.notes = [];
  await playing.play();
  await wait(1.5);
  expect([p.index, out.times]).toEqual([2, [0, 1]]);
});

test("the app is busy only while it plays", async () => {
  const {player: one} = player(practice(usual));
  expect(isBusy()).toBe(false);
  void one.play();
  expect(isBusy()).toBe(true);
  one.pause();
  expect(isBusy()).toBe(false);
  void one.play();
  one.close();
  expect(isBusy()).toBe(false);
});

test("at the end it stops, and playing starts from the beginning", async () => {
  const {p, player: playing} = player(practice(usual));
  await playing.play();
  await wait(5);
  expect([playing.playing, p.index]).toEqual([false, 2]);
  await playing.play();
  expect([playing.playing, p.index]).toEqual([true, 0]);
});

test("a loop goes round in time, and playing starts inside it", async () => {
  const {p, out, player: playing} = player(practice(usual, usual, usual));
  p.loop = {from: 1, to: 1};
  await playing.play();
  expect(p.index).toBe(3);
  await wait(6.5);
  expect([p.index, out.times]).toEqual([5, [0, 1, 2, 4, 5, 6]]);
});

test("nothing to play: it stays paused", async () => {
  const empty = player(practice({})), loop = player(practice(usual, {}));
  loop.p.loop = {from: 1, to: 1};
  for (const {player: playing, out} of [empty, loop]) {
    await playing.play();
    playing.strike();
    await wait(2);
    expect([playing.playing, out.clicks]).toEqual([false, []]);
  }
});

test("a new tempo counts from the next step on", async () => {
  const {p, out, player: playing} = player(practice(usual));
  await playing.play();
  p.tempo = 120;
  await wait(3);
  expect(out.times).toEqual([0, 1, 1.5]);
  expect(out.stretched.map(([from, factor]) => [Math.round(from * 1000) / 1000, factor])).toEqual([[1, 0.5]]);  // what rings on
});

test.each<[Hands, number[]]>([
  ["right", [0, 1, 4]],
  ["left", [0, 2, 4]],  // the next step was planned for the right hand only: the beat waits through it
])("with only the %s hand from now on, the beat stays", async (hands, times) => {
  const {p, out, player: playing} = player(practice(usual, usual));
  await playing.play();
  p.hands = hands;
  await wait(4.5);
  expect([out.times, p.step!.bar]).toEqual([times, 1]);
  expect(out.clicks.slice(0, 5).map(at => Math.round((at - out.clicks[0]) * 1000))).toEqual([0, 1000, 2000, 3000, 4000]);
  expect(out.silenced).toBe(0);
});

test("without a note left in the chosen hand it plays to the bar's end and stops", async () => {
  const {p, out, player: playing} = player(practice({R: [0], L: [0, 1, 2]}));
  await playing.play();
  p.hands = "right";
  await wait(3.5);
  expect([playing.playing, out.times]).toEqual([true, [0]]);
  await wait(1);
  expect(playing.playing).toBe(false);
});

test("a new order goes on from the same place", async () => {
  const {p, out, player: playing} = player(practice(usual, {...usual, repeat: true}, usual));
  p.order = "repeats";
  p.select(6);  // the second time through
  await playing.play();
  p.order = "printed";
  await wait(1.5);
  expect([p.index, out.times]).toEqual([1, [0, 1]]);
});

test.each<[string, (p: Practice) => void]>([
  ["loop", p => { p.loop = {from: 0, to: 0}; }],
  ["order", p => { p.order = "repeats"; }],
])("another %s in the middle of a bar lets nothing ring across the new jump", async (_, change) => {
  const {p, out, player: playing} = player(practice({...usual, repeat: true}, usual));
  p.pedal = true;  // down for both bars
  await playing.play();
  await wait(1.2);
  change(p);
  await wait(2.9);
  expect([p.index % 3, out.times.at(-1)]).toEqual([0, 4]);  // back at the start of the first bar
  const before = out.notes.filter(n => n.at < out.notes[0].at + 3.9);
  expect(before.length).toBe(4);
  expect(Math.max(...before.map(n => n.at + n.length)) - out.notes[0].at).toBeCloseTo(4);
});

test("another loop leaves the next step's grace note alone", async () => {
  const {p, out, player: playing} = player(practice(usual, {...usual, grace: true}, usual));
  p.pedal = true;
  await playing.play();
  await wait(3.5);
  p.loop = {from: 0, to: 1};
  await wait(0.7);
  const grace = out.notes.find(n => n.midi === 74)!;
  expect([out.silenced, grace.at + grace.length - out.notes[0].at]).toEqual([0, expect.closeTo(8)]);
});

test("a loop switched on elsewhere is entered at the next step, without the old notes and with its own grace note", async () => {
  const {p, out, player: playing} = player(practice(usual, usual, {...usual, grace: true}));
  await playing.play();
  p.loop = {from: 2, to: 2};
  await wait(1.2);
  expect([p.index, out.silenced, out.times]).toEqual([6, 1, [0, 1, 1.08]]);
});

test("going to another place while playing goes on from there at once, without the old notes", async () => {
  const {p, out, player: playing} = player(practice(usual, usual, usual));
  await playing.play();
  await wait(0.5);
  p.select(8);  // the last step, for two seconds
  await wait(0.1);
  expect([out.silenced, out.times]).toEqual([1, [0, 0.5]]);
  p.select(5);  // the last one of bar 2, for two seconds too
  await wait(0.1);
  expect([out.silenced, out.times]).toEqual([2, [0, 0.5, 0.6]]);
  await wait(2);
  expect([playing.playing, out.silenced, p.index, out.times]).toEqual([true, 2, 6, [0, 0.5, 0.6, 2.6]]);
});

test("going out of the loop while playing goes to the loop's start", async () => {
  const {p, player: playing} = player(practice(usual, usual, usual));
  p.loop = {from: 1, to: 1};
  await playing.play();
  await wait(1.1);
  p.select(8);
  await wait(0.1);
  expect([playing.playing, p.index]).toEqual([true, 3]);
});

test("a loop switched off during its last step is left behind, in time", async () => {
  const {p, out, player: playing} = player(practice(usual, {R: [1, 2]}, usual));
  p.loop = {from: 1, to: 1};
  p.select(4);  // quarter 2 of bar 2; the loop would go on after 3 quarters, the next bar begins after 2
  await playing.play();
  p.loop = null;
  await wait(2.5);
  expect([p.index, out.times]).toEqual([5, [0, 2]]);
});

test("another hand switched on during the last step of the first one goes on", async () => {
  const {p, out, player: playing} = player(practice({R: [0], L: [0]}, {}, {L: [1]}));
  p.hands = "right";
  p.select(0);
  void playing.play();
  await wait(1);
  p.hands = "left";
  await wait(8.5);
  expect([playing.playing, out.times]).toEqual([true, [0, 9]]);
});

test("the speaker and the metronome change the volume at once, not the plan", async () => {
  const {p, out, player: playing} = player(practice(usual));
  flushSync();
  await playing.play();
  p.sound = false;
  flushSync();
  p.metronome = true;
  flushSync();
  expect(out.volumes).toEqual([[true, false], [false, false], [false, true]]);
  await wait(1.5);
  expect([out.times, out.clicks.length, out.silenced]).toEqual([[0, 1], 2, 0]);
});

test("hush ends a struck step at once, also one that still waits for the sound", async () => {
  const {out, player: playing} = player(practice(usual));
  await playing.strike();
  playing.hush();
  expect([out.notes.length, out.silenced]).toEqual([2, 1]);
  void playing.strike();
  playing.hush();
  await wait(1);
  expect(out.notes).toHaveLength(2);
});

test("stepping by hand pauses, moves and strikes once, without clicks and pedal", async () => {
  const {p, out, player: playing} = player(practice(usual, usual));
  p.pedal = true;
  await playing.play();
  out.notes = [];
  out.clicks = [];
  playing.forward();
  await wait(5);
  expect([playing.playing, out.silenced, p.index, out.clicks]).toEqual([false, 1, 1, []]);
  expect(out.notes.map(n => n.length)).toEqual([1]);
  playing.back();
  await wait(0);
  expect([p.index, out.notes.length]).toEqual([0, 3]);
  playing.back();  // already at the start
  await wait(0);
  expect(out.notes.length).toBe(3);
});

test("the sound may rest after a pause, the end or a struck step, but not while it plays", async () => {
  const {out, player: playing} = player(practice({R: [0]}, {}, {R: [3]}));
  await playing.play();
  await wait(10);  // through a long rest
  expect([playing.playing, out.resting]).toEqual([true, false]);
  playing.pause();
  expect(out.resting).toBe(true);
  await playing.play();
  expect(out.resting).toBe(false);
  await wait(20);
  expect([playing.playing, out.resting]).toEqual([false, true]);
  await playing.strike();
  expect(out.resting).toBe(true);
});

test("a step struck while the sound doesn't answer leaves it resting", async () => {
  const {out, player: playing} = player(practice(usual), new Paper(() => new Promise(() => {})));
  void playing.strike();
  expect(out.resting).toBe(false);
  await wait(1.1);
  expect(out.resting).toBe(true);
});

test("without an answer from the sound it goes on silently after a second, and the sound may join in", async () => {
  let answer = () => {};
  const {p, out, player: playing} = player(practice(usual), new Paper(() => new Promise(done => { answer = done; })));
  const started = playing.play();
  await wait(0.9);
  expect([playing.playing, playing.silent, out.notes.length]).toEqual([true, false, 0]);
  await wait(0.2);
  await started;
  expect(playing.silent).toBe(true);
  await wait(1);
  expect(p.index).toBe(1);
  answer();
  await wait(0);
  expect(playing.silent).toBe(false);
});

test("if the sound fails it goes on silently", async () => {
  const {p, player: playing} = player(practice(usual), new Paper(() => Promise.reject(new Error("no sound"))));
  void playing.play();
  await wait(1.5);
  expect([playing.silent, playing.playing]).toEqual([true, true]);
  await wait(1);
  expect(p.index).toBeGreaterThan(0);
  playing.pause();
  expect(playing.silent).toBe(false);
});

test("of the steps struck while the sound isn't ready only the last one sounds, and none after a second", async () => {
  let answer = () => {};
  const {out, player: playing} = player(practice(usual), new Paper(() => new Promise(done => { const before = answer; answer = () => { before(); done(); }; })));
  playing.forward();
  playing.forward();
  answer();
  await wait(0);
  expect(out.notes.length).toBe(1);
  playing.back();
  await wait(1.1);
  answer();
  await wait(0);
  expect(out.notes.length).toBe(1);
});

test("pausing before the sound is ready keeps it paused", async () => {
  const {out, player: playing} = player(practice(usual), new Paper(() => new Promise(() => {})));
  void playing.play();
  await wait(0.5);
  playing.pause();
  await wait(2);
  expect([playing.playing, out.notes]).toEqual([false, []]);
});

test("it pauses when the page is hidden", async () => {
  const {player: playing} = player(practice(usual));
  await playing.play();
  const hidden = vi.spyOn(document, "visibilityState", "get").mockReturnValue("hidden");
  document.dispatchEvent(new Event("visibilitychange"));
  hidden.mockRestore();
  expect(playing.playing).toBe(false);
});

test("it keeps the screen on while playing, and closes the sound at the end", async () => {
  const release = vi.fn(async () => {});
  const request = vi.spyOn(navigator.wakeLock, "request").mockResolvedValue({release} as unknown as WakeLockSentinel);
  const {out, player: playing} = player(practice(usual));
  expect(request).not.toHaveBeenCalled();
  await playing.play();
  expect([request.mock.calls.length, release.mock.calls.length]).toEqual([1, 0]);
  playing.close();
  request.mockRestore();
  expect([playing.playing, release.mock.calls.length, out.closed]).toEqual([false, 1, true]);
});

const missing = {id: "2", number: 2, before: 1};

test("a page that joins while the music plays is played on into, and what sounds is left alone", async () => {
  const {p, out, player: playing} = player(withPages([made("1", usual)], [missing]));
  await playing.play();
  await wait(3);  // in the last step
  p.setPages([p.piece.pages[0], made("2", usual)]);
  await wait(3.5);
  expect([playing.playing, p.step!.bar, out.silenced, out.times]).toEqual([true, 1, 0, [0, 1, 2, 4, 5, 6]]);
});

test("an earlier page that is read again, or joins, neither stops the music nor moves it", async () => {
  const {p, out, player: playing} = player(withPages([made("1", usual), made("3", usual, usual)]));
  p.select(3);
  await playing.play();
  await wait(1.5);
  p.setPages([made("1", usual, usual, usual), p.piece.pages[1]]);
  flushSync();
  await wait(1);
  p.setPages([p.piece.pages[0], made("2", usual), p.piece.pages[1]]);
  flushSync();
  await wait(3);
  expect([playing.playing, p.timeline.bars[p.step!.bar], out.silenced, out.times]).toMatchObject([true, {page: 2, barOnPage: 1}, 0, [0, 1, 2, 4, 5]]);
});

test("where a page isn't ready it pauses and says so, and goes on from there once it is", async () => {
  const {p, player: playing} = player(withPages([made("1", usual), made("3", usual)], [missing]));
  await playing.play();
  await wait(4.5);
  expect([playing.playing, playing.waiting, p.index]).toEqual([false, true, 2]);
  await playing.play();  // still not there: not from the beginning
  expect([playing.playing, playing.waiting, p.index]).toEqual([true, false, 2]);
  await wait(2.5);
  expect([playing.playing, playing.waiting]).toEqual([false, true]);
  p.setPages([p.piece.pages[0], made("2", usual), p.piece.pages[1]]);
  expect(playing.waiting).toBe(false);
  await playing.play();
  expect([playing.playing, p.step!.bar, p.place]).toEqual([true, 1, {bar: 2, step: 1}]);
  playing.forward();
  expect(playing.waiting).toBe(false);
});

test("a missing last page is no end: playing doesn't start from the beginning", async () => {
  const {p, player: playing} = player(withPages([made("1", usual)], [missing]));
  await playing.play();
  await wait(5);
  expect([playing.playing, playing.waiting]).toEqual([false, true]);
  await playing.play();
  expect(p.index).toBe(2);
  playing.back();
  expect(playing.waiting).toBe(false);
});

test("a loop that ends before a missing page goes round", async () => {
  const {p, player: playing} = player(withPages([made("1", usual, usual)], [missing]));
  p.loop = {from: 1, to: 1};
  await playing.play();
  await wait(9);
  expect([playing.playing, p.step!.bar]).toEqual([true, 1]);
});

test("rests before a missing page don't hide that it is missing", async () => {
  const {p, out, player: playing} = player(withPages([made("1", usual, {L: [0]}, {L: [0]})], [missing]));
  p.hands = "right";
  p.metronome = true;
  await playing.play();
  await wait(11);
  expect([playing.playing, playing.gap, p.step!.bar]).toEqual([true, undefined, 0]);
  await wait(1.5);
  expect([playing.playing, playing.gap, out.clicks.length]).toEqual([false, missing, 12]);
  p.setPages([p.piece.pages[0], made("2", {R: [1]})]);
  await playing.play();
  await wait(1.5);
  expect([playing.playing, p.step!.bar]).toEqual([true, 3]);
});

test("a page that joins before the place takes nothing from what is said about the missing one", async () => {
  const {p, player: playing} = player(withPages([made("2", usual)], [{id: "1", number: 1, before: 0}, {id: "3", number: 3, before: 1}]));
  await playing.play();
  await wait(4.5);
  p.setPages([made("1", usual), p.piece.pages[0]], [{id: "3", number: 3, before: 2}]);
  flushSync();
  expect(playing.gap?.number).toBe(3);
});

test("the chosen sound is loaded once it is wanted, then each new one, while the beat goes on; what fails is said, and tried again with Play", async () => {
  const {p, out, player: playing} = player(practice(usual, usual));
  flushSync();
  expect([out.sounds, out.loads]).toEqual([["upright"], 0]);
  await playing.play();
  await wait(1.5);
  out.there = false;
  p.setInstrument("guitar");
  flushSync();
  await wait(1);
  expect([out.sounds.at(-1), out.loads, playing.soundMissing, playing.playing, out.notes.at(-1)!.midi < out.notes[0].midi]).toEqual(["clean", 2, true, true, true]);
  playing.pause();
  out.there = true;
  await playing.play();
  await wait(0.1);
  expect([out.loads, playing.soundMissing]).toEqual([3, false]);
});
