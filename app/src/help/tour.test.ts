import {afterEach, beforeEach, describe, expect, onTestFinished, test, vi} from "vitest";
import {commands} from "vitest/browser";
import type {Output} from "../player/audio.ts";
import {Player} from "../player/player.svelte.ts";
import {Editing} from "../practice/editing.svelte.ts";
import {Practice, type Piece} from "../practice/practice.svelte.ts";
import {Settings} from "../settings/settings.svelte.ts";
import {TOPICS, type Topic} from "./topics.ts";
import {Tour} from "./tour.svelte.ts";

type Row = "R" | "L" | "V";
const layout = (bars: number) => ({width: 1000, height: 1000, systems: [{top: 0, bottom: 1, bars: Array.from({length: bars + 1}, (_, i) => i / bars)}]});

/** Made-up music in 4/4: quarter notes in every bar, for the hands and the voice that are wanted. */
function made(bars: number, rows: Row[], tempo = 100): Piece {
  const notes = (staff: number) => `<note><pitch><step>C</step><octave>4</octave></pitch><duration>1</duration><staff>${staff}</staff></note>`.repeat(4);
  const part = (id: string, staves: number, inside: string) => `<part id="${id}">${
    `<measure><attributes><divisions>1</divisions><staves>${staves}</staves></attributes>${inside}</measure>`.repeat(bars)}</part>`;
  const rest = (staff: number) => `<note><rest/><duration>4</duration><staff>${staff}</staff></note>`;
  const hand = (row: Row, staff: number) => rows.includes(row) ? notes(staff) : rest(staff);
  const piano = part("P2", 2, `${hand("R", 1)}<backup><duration>4</duration></backup>${hand("L", 2)}`);
  const voice = (id: string) => part(id, 1, notes(1));  // two of them, if there is no piano: one alone counts as a hand
  const xml = `<score-partwise>${rows.includes("V") ? voice("P1") : ""}${rows.some(row => row !== "V") ? piano : voice("P2")}</score-partwise>`;
  return {id: "made-up", title: "Made up", tempo, pages: [{id: "", picture: "", xml, layout: layout(bars)}]};
}

async function elise(): Promise<Piece> {
  const file = (name: string) => commands.readFile(`public/pieces/fuer-elise/${name}`);
  return {id: "fuer-elise", title: "Für Elise", tempo: 72, pages: [
    {id: "", picture: "", xml: await file("page-1.musicxml"), layout: JSON.parse(await file("page-1.layout.json"))}]};
}

/** Counts what is planned to sound, and what of it is still to come or sounding. */
class Ear implements Output {
  heard = 0;
  clicks = 0;
  ringing = false;
  now() { return performance.now() / 1000; }
  use() {}
  async load() { return true; }
  async ready() {}
  note() { this.heard++; this.ringing = true; }
  click() { this.clicks++; this.ringing = true; }
  volume() {}
  stretch() {}
  cut() {}
  press() {}
  release() {}
  drop() {}
  silence() { this.ringing = false; }
  idle() {}
  close() {}
}

function open(piece: Piece, topics?: Topic[]) {
  const saved = new Map<string, string>();
  const settings = new Settings({getItem: (key: string) => saved.get(key) ?? null, setItem: (key: string, value: string) => void saved.set(key, value)} as Storage);
  const p = new Practice(piece, settings), ear = new Ear(), player = new Player(p, ear), editing = new Editing(p, () => { throw new Error("corrected"); });
  const tour = new Tour(p, player, editing, topics);
  onTestFinished(() => { tour.stop(); player.close(); });
  return {p, ear, player, tour, editing, saved};
}

const state = (p: Practice) => ({place: p.step && [p.step.from, p.step.pass], hands: p.hands, shown: p.instrumentShown, voice: p.voice, loop: p.loop,
  order: p.order, tempo: p.tempo, sound: p.sound, metronome: p.metronome, pedal: p.pedal, pedalRule: p.pedalRule});
const pass = (seconds: number) => vi.advanceTimersByTimeAsync(seconds * 1000);

beforeEach(() => { vi.useFakeTimers({toFake: ["setTimeout", "clearTimeout", "performance"]}); });
afterEach(() => { vi.restoreAllMocks(); vi.useRealTimers(); });

describe("going through the topics", () => {
  let did: string[];
  const topic = (id: string, more: Partial<Topic> = {}): Topic => ({id, title: id, text: id, target: id, async show(p, _player, wait) {
    did.push(`${id} at tempo ${p.tempo}`);
    p.tempo = 40;
    await wait(5);
    did.push(`${id} done`);
  }, ...more});
  const three = () => open(made(2, ["R", "L"]), [topic("a"), topic("no", {fits: () => false}), topic("b"), topic("c")]).tour;
  beforeEach(() => { did = []; });

  test("on the guitar there are no topics for hands and pedal, and others about the neck", async () => {
    const {p, tour} = open(await elise());
    p.setInstrument("guitar");
    expect(tour.topics.map(({id}) => id).join(" ")).toBe("place steps neck play tempo loop neck room correcting keys add");
  });

  test("a topic that doesn't fit is left out, and after the last one the tour ends", async () => {
    const tour = three();
    expect([tour.topics.map(({id}) => id), tour.topic]).toEqual([["a", "b", "c"], null]);
    tour.start();
    for (const id of ["a", "b", "c"]) {
      expect(tour.topic?.id).toBe(id);
      await pass(6);
      tour.next();
    }
    expect(tour.topic).toBeNull();
    expect(did).toEqual(["a at tempo 100", "a done", "b at tempo 100", "b done", "c at tempo 100", "c done"]);
  });

  test.each<[string, (tour: Tour) => void, string]>([
    ["next", tour => tour.next(), "c"], ["back", tour => tour.back(), "a"],
    ["replay", tour => tour.replay(), "b"], ["choosing a topic", tour => tour.start("c"), "c"],
  ])("%s in the middle of a demonstration ends it at once and starts from the state before", async (_, go, then) => {
    const tour = three();
    tour.start("b");
    await pass(1);
    go(tour);
    expect(tour.topic?.id).toBe(then);
    expect(did).toEqual(["b at tempo 100", `${then} at tempo 100`]);
    await pass(10);
    expect(did).toEqual(["b at tempo 100", `${then} at tempo 100`, `${then} done`]);
  });

  test("before the first topic there is nothing, and without a tour the buttons do nothing", () => {
    const tour = three();
    tour.next();
    tour.back();
    tour.replay();
    expect(tour.topic).toBeNull();
    tour.start();
    tour.back();
    expect([tour.topic?.id, did.length]).toEqual(["a", 1]);
  });

  test("a control is pressed for a moment only", async () => {
    const {tour} = open(made(2, ["R"]), [topic("a", {async show(_p, _player, wait, press) { press("play"); await wait(5); }})]);
    tour.start();
    expect(tour.pressed).toBe("play");
    await pass(1);
    expect(tour.pressed).toBeNull();
    tour.replay();
    tour.stop();
    expect(tour.pressed).toBeNull();
  });
});

describe("the demonstrations", () => {
  const PIECES: [string, () => Piece | Promise<Piece>, string][] = [
    ["Für Elise", elise, "place steps notes play tempo hands loop pedal along room correcting keys add"],
    ["one bar for one hand", () => made(1, ["R"]), "place steps notes play tempo loop pedal along room correcting keys add"],
    ["a slow piece with a voice", () => made(6, ["R", "L", "V"], 30), "place steps notes play tempo hands voice loop pedal along room correcting keys add"],
    ["voices alone", () => made(3, ["V"]), "place steps notes play tempo voice loop correcting keys add"],
  ];

  test.each(PIECES)("%s: each takes at most 8 seconds, leaves no sound, no change and nothing saved", async (_, piece, ids) => {
    const {p, ear, player, tour, editing, saved} = open(await piece());
    expect(tour.topics.map(({id}) => id).join(" ")).toBe(ids);
    p.order = "repeats";
    p.sound = false;
    p.metronome = true;
    p.hands = "left";  // some of the pieces have none
    p.loop = {from: 0, to: 0};
    p.select(p.steps.length - 1);
    const before = state(p), savedBefore = [...saved];
    for (const {id} of tour.topics) {
      const show = vi.spyOn(TOPICS.find(topic => topic.id === id)!, "show");
      tour.start(id);
      expect(p.sound).toBe(false);
      let ended = false;
      void show.mock.results[0].value.then(() => { ended = true; });
      await pass(8);
      expect([id, ended, player.playing]).toEqual([id, true, false]);
      tour.replay();
      await pass(1.5);
      tour.stop();
      expect([id, state(p), player.playing, ear.ringing, editing.on]).toEqual([id, before, false, false, false]);
      const {heard, clicks} = ear;
      await pass(5);
      expect([ear.heard, ear.clicks]).toEqual([heard, clicks]);
    }
    expect([...saved]).toEqual(savedBefore);
  });

  /** What `see` returns, each time it changes during a demonstration. */
  async function seen(id: string, see: (p: Practice, ear: Ear, editing: Editing) => unknown, piece?: Piece) {
    const {p, ear, tour, editing} = open(piece ?? await elise()), all: string[] = [];
    tour.start(id);
    for (let i = 0; i <= 80; i++) {
      const now = JSON.stringify(see(p, ear, editing));
      if (now !== all.at(-1)) all.push(now);
      await pass(0.1);
    }
    return all.map(text => JSON.parse(text));
  }

  test("the place moves over three steps, then to another bar", async () => {
    const places = await seen("place", p => [p.index, p.step!.bar]);
    expect(places.map(([index]) => index).slice(0, 4)).toEqual([0, 1, 2, 3]);
    expect(places).toHaveLength(5);
    expect(places[4][1]).not.toBe(places[3][1]);
  });
  test("three steps forward, one back", async () => {
    expect(await seen("steps", p => p.index)).toEqual([0, 1, 2, 3, 2]);
  });
  test("two bars are played", async () => {
    expect(await seen("play", p => p.step!.bar)).toEqual([1, 2]);  // after the upbeat
  });
  test("it plays slower, with clicks", async () => {
    const tempos = await seen("tempo", (p, ear) => ear.clicks > 0 ? p.tempo : 0);
    expect([tempos[0], tempos[1], tempos.at(-1) < 60]).toEqual([0, 72, true]);
  });
  test("the hands go left, both, right", async () => {
    expect((await seen("hands", p => p.hands)).slice(-3)).toEqual(["left", "both", "right"]);
  });
  test("the voice is shown and hidden", async () => {
    expect(await seen("voice", p => p.voice, made(2, ["R", "V"]))).toEqual([true, false]);
  });
  test("a loop of two bars comes round once", async () => {
    expect(await seen("loop", p => [p.loop?.from, p.loop?.to, p.step!.bar])).toEqual([[1, 2, 1], [1, 2, 2], [1, 2, 1]]);
  });
  test("the same bar sounds without and with the pedal", async () => {
    expect(await seen("pedal", (p, ear) => ear.heard > 0 && [p.pedal, p.step!.bar])).toEqual([false, [false, 2], [true, 2]]);
  });
  test("correcting starts, a note after the other is picked, and it ends", async () => {
    const notes = await seen("correcting", (p, _, editing) => editing.on && [p.index, editing.note!.step]);
    expect(notes).toEqual([false, [0, "E"], [1, "D"], false]);
  });
  test("while correcting is shown, no key or tap changes the piece", async () => {
    const {p, tour, editing} = open(await elise());
    tour.start("correcting");
    await pass(1);
    expect([editing.on, editing.note !== null]).toEqual([true, true]);
    const before = p.timeline;
    for (const change of [() => editing.stepBy(-1), () => editing.setPitch(60), () => editing.remove(), () => editing.undo()]) change();  // else it throws
    expect(p.timeline).toBe(before);
  });

  test("the piano goes away and comes back", async () => {
    expect((await seen("room", p => p.instrumentShown)).slice(-2)).toEqual([false, true]);
  });
});

describe("what the user takes over from a demonstration", () => {
  test("held, it goes no further but shows what it did; then a tempo set meanwhile is kept and saved", async () => {
    const {p, player, ear, tour, saved} = open(made(8, ["R", "L"]));
    const before = state(p);
    tour.start("loop");
    await pass(2);
    expect(player.playing).toBe(true);
    tour.hold();
    p.tempo = 115;
    await pass(8);
    expect([p.loop, player.playing, ear.ringing, tour.topic?.id, saved.size]).toEqual([{from: 0, to: 1}, false, false, "loop", 0]);
    tour.stop({keep: "tempo"});
    expect(state(p)).toEqual({...before, tempo: 115});
    expect(JSON.parse([...saved.values()][0]).pieces).toEqual({"made-up": {tempo: 115}});
  });

  test("a loop is kept only where there was none", () => {
    const {p, tour} = open(made(8, ["R", "L"]));
    for (const [before, after] of [[null, {from: 0, to: 1}], [{from: 3, to: 5}, {from: 3, to: 5}]]) {
      p.loop = before;
      tour.start("loop");
      tour.stop({keep: "loop"});
      expect(p.loop).toEqual(after);
    }
  });
});

describe("music that played before the tour", () => {
  test("goes on from its place when the tour ends", async () => {
    const {p, player, tour} = open(made(8, ["R", "L"]));
    p.select(9);
    await player.play();
    tour.start("hands");
    expect(player.playing).toBe(false);
    await pass(2);
    tour.stop();
    expect([player.playing, p.index]).toEqual([true, 9]);
  });

  test.each([[true, true], [true, false], [false, true], [false, false]])("played before: %s; the end asks for playing: %s", async (before, play) => {
    const {p, player, tour} = open(made(8, ["R", "L"]));
    p.select(9);
    if (before) await player.play();
    const started = vi.spyOn(player, "play");
    tour.start("keys");
    tour.stop({play});
    await pass(0.1);
    expect([player.playing, p.index, started.mock.calls.length]).toEqual([play, 9, play ? 1 : 0]);
  });

  test("stays paused when the tour ends because the page is hidden", async () => {
    const {p, player, tour} = open(made(8, ["R", "L"]));
    await player.play();
    const before = state(p);
    tour.start("play");
    await pass(2);
    vi.spyOn(document, "visibilityState", "get").mockReturnValue("hidden");
    document.dispatchEvent(new Event("visibilitychange"));
    expect([tour.topic, player.playing, state(p)]).toEqual([null, false, before]);
  });
});
