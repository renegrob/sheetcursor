import {describe, expect, test} from "vitest";
import {commands} from "vitest/browser";
import {Settings} from "../settings/settings.svelte.ts";
import {Practice, type Piece} from "./practice.svelte.ts";

// Made-up music: bars of 4/4, two on each line of a picture 1000 wide, so bar 1 is at x 0 to 0.5 and bar 2 at 0.5 to 1.
// A bar gives the quarters on which each hand plays, each note until the next one; the note on quarter q stands q + 1 tenths into the bar.
type Hand = number[];
interface Bar { R?: Hand; L?: Hand; repeat?: boolean }
const usual: Bar = {R: [0, 1], L: [0, 2]};  // with both hands: a step on quarters 0, 1 and 2

function xml(bars: Bar[]) {
  const hand = (quarters: Hand, staff: number, left: number) => [0, 1, 2, 3].filter(q => quarters.includes(q) || q < Math.min(...quarters)).map((q, i, all) =>
    `<note>${quarters.includes(q) ? `<!--imgpos: ${left + (q + 1) * 100}, 0--><pitch><step>C</step><octave>${6 - staff}</octave></pitch>` :
      "<rest/>"}<duration>${(all[i + 1] ?? 4) - q}</duration><staff>${staff}</staff></note>`).join("");
  return `<score-partwise><part id="P1">${bars.map((bar, i) => `<measure><attributes><divisions>1</divisions><staves>2</staves></attributes>` +
    hand(bar.R ?? [], 1, i % 2 * 500) + "<backup><duration>4</duration></backup>" + hand(bar.L ?? [], 2, i % 2 * 500) +
    (bar.repeat ? `<barline><repeat direction="backward"/></barline>` : "") + "</measure>").join("")}</part></score-partwise>`;
}

const layout = (lines: number) => ({width: 1000, height: 1000, systems:
  Array.from({length: lines}, (_, i) => ({top: 0.1 + i * 0.3, bottom: 0.3 + i * 0.3, bars: [0, 0.5, 1]}))});

const piece = (...pages: Bar[][]): Piece => ({id: "made-up", title: "Made up", tempo: 80,
  pages: pages.map((bars, i) => ({id: `page ${i + 1}`, picture: "", xml: xml(bars), layout: layout(Math.ceil(bars.length / 2))}))});

const none = {getItem: () => null, setItem: () => {}} as unknown as Storage;
const practice = (p: Piece, settings = new Settings(none)) => new Practice(p, settings);
const four = () => practice(piece([usual, usual, usual, usual]));

/** Bar and quarter of the current step, both from 0. */
const at = (p: Practice) => p.step && [p.step.bar, (p.step.from - p.timeline.bars[p.step.bar].start) / 10080];

test("Für Elise starts with both hands and the piano, at its own tempo", async () => {
  const file = (name: string) => commands.readFile(`public/pieces/fuer-elise/${name}`);
  const p = practice({id: "fuer-elise", title: "Für Elise", tempo: 72, pages: [
    {id: "", picture: "", xml: await file("page-1.musicxml"), layout: JSON.parse(await file("page-1.layout.json"))}]});
  expect([p.hands, p.instrumentShown, p.voice, p.hasVoice, p.order, p.loop]).toEqual(["both", true, false, false, "repeats", null]);
  expect([p.sound, p.metronome, p.pedal, p.pedalRule, p.tempo]).toEqual([true, false, true, "sheet", 72]);
  expect(p.rows).toEqual(["R", "L"]);
  expect([p.index, p.step, p.place]).toEqual([0, p.steps[0], {bar: 0, step: 1}]);
});

test("without a tempo it is 100, and without pedal marks the pedal goes with the harmony", () => {
  const p = practice({...piece([usual]), tempo: 0});
  expect([p.tempo, p.pedalRule]).toEqual([100, "harmony"]);
});

test("a tempo out of the slider's range is brought into it, without saving", () => {
  const settings = new Settings(none), tempo = (value: number, beats = "") => {
    const made = piece([usual]);
    made.pages[0].xml = made.pages[0].xml.replace("<staves>", `${beats}<staves>`);
    return practice({...made, tempo: value}, settings).tempo;
  };
  expect([tempo(10), tempo(250)]).toEqual([30, 200]);
  const half = "<time><beats>2</beats><beat-type>2</beat-type></time>";
  expect([tempo(40, half), tempo(390, half), tempo(500, half)]).toEqual([60, 390, 400]);
  expect(settings.forPiece("made-up")).toEqual({});
  settings.savePiece("made-up", {tempo: 900});
  expect(tempo(72)).toBe(200);
  expect(settings.forPiece("made-up")).toEqual({tempo: 900});
});

test("tempo and pedal are saved for the piece once they are changed", () => {
  const settings = new Settings(none), p = practice(piece([usual]), settings);
  expect(settings.forPiece("made-up")).toEqual({});
  p.tempo = 61.5;
  p.pedal = false;
  p.pedalRule = "bass";
  expect(settings.forPiece("made-up")).toEqual({tempo: 61.5, pedal: false, pedalRule: "bass"});
  const again = practice(piece([usual]), settings);
  expect([again.tempo, again.pedal, again.pedalRule]).toEqual([61.5, false, "bass"]);
});

test("what is only tried out is put back and never saved", () => {
  const settings = new Settings(none), p = practice(piece([usual, usual, usual]), settings);
  p.tempo = 90;
  p.loop = {from: 1, to: 2};
  p.select(4);
  const state = () => ({at: at(p), hands: p.hands, shown: p.instrumentShown, voice: p.voice, loop: p.loop, order: p.order, tempo: p.tempo,
    sound: p.sound, metronome: p.metronome, pedal: p.pedal, pedalRule: p.pedalRule});
  const before = state(), saved = () => [settings.order, settings.forPiece("made-up")], savedBefore = saved();

  const putBack = p.tryOut();
  Object.assign(p, {hands: "left", instrumentShown: false, voice: true, loop: null, order: "repeats", tempo: 40,
    sound: false, metronome: true, pedal: false, pedalRule: "bar"});
  p.select(0);
  expect([p.tempo, p.order, p.pedal, saved()]).toEqual([40, "repeats", false, savedBefore]);
  putBack();
  expect([state(), saved()]).toEqual([before, savedBefore]);
  p.tempo = 50;
  expect(settings.forPiece("made-up").tempo).toBe(50);
});

test("a stored rule for marks counts for nothing in a piece without them", () => {
  const settings = new Settings(none);
  settings.savePiece("made-up", {pedalRule: "sheet"});
  expect(practice(piece([usual]), settings).pedalRule).toBe("harmony");
});

test("a piece without hands starts with its voices shown, so that the screen isn't empty, and has no piano", () => {
  const part = (id: string) => `<part id="${id}"><measure><note><pitch><step>C</step><octave>4</octave></pitch>` +
    "<duration>4</duration></note></measure></part>";
  const p = practice({...piece(), pages: [{id: "", picture: "", layout: layout(1), xml: `<score-partwise>${part("P1")}${part("P2")}</score-partwise>`}]});
  expect([p.hasVoice, p.voice, p.hasInstrument, p.instrumentShown, p.rows, p.steps.length]).toEqual([true, true, false, false, ["V1", "V2"], 1]);
  p.instrumentShown = true;
  expect(p.instrumentShown).toBe(false);
});

test("the notes of the current line are those that sound on it, also when tied from the line before", () => {
  const music = piece([{R: [0]}, {R: [3]}, {R: [0]}, {L: [2]}], [{R: [3]}]);
  const notes = music.pages[0].xml.split("<pitch>");  // the second is tied to the third
  notes[2] = notes[2].replace("<staff>", `<tie type="start"/><staff>`);
  notes[3] = notes[3].replace("<staff>", `<tie type="stop"/><staff>`);
  music.pages[0].xml = notes.join("<pitch>");
  const p = practice(music), bars = () => p.lineNotes.map(note => note.bar), noteIn = (bar: number) => p.steps.findIndex(step => step.bar === bar && step.struck.length);
  expect(bars()).toEqual([0, 1]);
  p.select(noteIn(3));  // the left hand
  expect(bars()).toEqual([1, 3]);
  p.select(noteIn(4));
  expect(bars()).toEqual([4]);
});

describe("stepping", () => {
  test("stops at both ends", () => {
    const p = practice(piece([usual]));
    p.back();
    expect(p.index).toBe(0);
    for (let i = 0; i < 5; i++) p.forward();
    expect(p.index).toBe(2);
    p.back();
    expect(p.index).toBe(1);
  });

  test("select goes to a step that exists", () => {
    const p = four();
    p.select(4);
    for (const index of [-1, 12, 1.5]) p.select(index);
    expect([p.index, p.place]).toEqual([4, {bar: 2, step: 2}]);
  });

  test("a loop takes the current and the next bar and goes round", () => {
    const p = four();
    p.select(5);  // bar 1, quarter 2
    p.toggleLoop();
    expect(p.loop).toEqual({from: 1, to: 2});
    p.select(8);
    p.forward();
    expect(at(p)).toEqual([1, 0]);
    p.back();
    expect(at(p)).toEqual([2, 2]);
    p.toggleLoop();
    p.forward();
    expect([p.loop, at(p)]).toEqual([null, [3, 0]]);
  });

  test("a loop in the last bar is that bar", () => {
    const p = four();
    p.select(10);
    p.toggleLoop();
    expect(p.loop).toEqual({from: 3, to: 3});
  });

  test("a loop's ends are kept in order and within the piece", () => {
    const p = four();
    p.loop = {from: 2, to: 1};
    expect(p.loop).toEqual({from: 1, to: 2});
    p.loop = {from: 9, to: -2};
    expect(p.loop).toEqual({from: 0, to: 3});
  });

  test("from outside the loop it goes to the loop", () => {
    const p = four();
    p.loop = {from: 1, to: 2};
    p.forward();
    expect(at(p)).toEqual([1, 0]);
    p.select(11);
    p.back();
    expect(at(p)).toEqual([2, 2]);
  });
});

test("the hands go both, right, left; with the piano hidden both are stepped", () => {
  const p = four();
  p.nextHands();
  expect([p.hands, p.rows]).toEqual(["right", ["R"]]);
  p.nextHands();
  expect([p.hands, p.rows]).toEqual(["left", ["L"]]);
  p.instrumentShown = false;
  expect(p.rows).toEqual(["R", "L"]);
  p.instrumentShown = true;
  expect([p.hands, p.rows]).toEqual(["left", ["L"]]);
  p.nextHands();
  expect(p.hands).toBe("both");
});

test("a hand without any notes leaves no step, and nothing fails", () => {
  const p = practice(piece([{R: [0]}, {R: [0]}]));
  p.select(1);
  p.hands = "left";
  expect([p.steps, p.step, p.place, p.line]).toEqual([[], undefined, null, null]);
  p.forward();
  p.back();
  p.goTo(0, 0.5, 0.2);
  p.toggleLoop();
  p.forward();
  expect(p.step).toBeUndefined();
  p.hands = "both";
  expect(at(p)).toEqual([1, 0]);
});

test("the bars of a loop have their places on the pages", () => {
  const p = practice(piece([usual, usual, usual], [usual]));
  expect(p.loopPlaces).toEqual([]);
  p.loop = {from: 1, to: 3};
  expect(p.loopPlaces).toEqual([
    {page: 0, top: 0.1, bottom: 0.3, left: 0.5, right: 1},
    {page: 0, top: 0.4, bottom: 0.6, left: 0, right: 0.5},
    {page: 1, top: 0.1, bottom: 0.3, left: 0, right: 0.5},
  ]);
});

test("changing hands, voice, order or loop keeps the place", () => {
  const settings = new Settings(none), p = practice(piece([usual, {...usual, repeat: true}, usual]), settings);
  p.order = "repeats";
  expect([settings.order, p.steps.length]).toEqual(["repeats", 15]);
  p.select(8);  // bar 0 again, quarter 2
  p.hands = "right";  // nothing there: on to the next one
  expect(at(p)).toEqual([1, 0]);
  p.hands = "both";  // and back again, as nothing was stepped
  expect([p.index, at(p)]).toEqual([8, [0, 2]]);
  p.voice = true;
  expect(p.index).toBe(8);
  p.toggleLoop();  // printed order while it is on
  expect([p.steps.length, at(p)]).toEqual([9, [0, 2]]);
  p.toggleLoop();
  expect([p.order, p.index]).toEqual(["repeats", 8]);
  p.order = "printed";
  expect(at(p)).toEqual([0, 2]);
});

describe("a tap on the sheet", () => {
  test("picks the line nearest to y, then the step nearest to x", () => {
    const p = practice(piece([usual, usual, usual], [usual]));
    p.goTo(0, 0.77, 0.42);  // between the lines, nearer to the second
    expect([at(p), p.line]).toEqual([[2, 2], {page: 0, top: 0.4, bottom: 0.6}]);
    p.goTo(0, 0.62, 0);
    expect([at(p), p.line]).toEqual([[1, 0], {page: 0, top: 0.1, bottom: 0.3}]);
    p.goTo(1, 0.2, 0.9);
    expect([at(p), p.line, p.place]).toEqual([[3, 1], {page: 1, top: 0.1, bottom: 0.3}, {bar: 4, step: 2}]);
    p.goTo(2, 0.1, 0.2);
    expect(at(p)).toEqual([3, 1]);
  });

  test("takes the first time through a repeat", () => {
    const p = practice(piece([usual, {...usual, repeat: true}]));
    p.order = "repeats";
    p.select(11);
    p.goTo(0, 0.1, 0.2);
    expect(p.index).toBe(0);
  });

  test("on a line without a shown note takes the next one, else the one before, where rests can't be picked", () => {
    const right = {R: [0]}, left = {L: [0, 1]};
    const p = practice(piece([left, left, right, right, left, left]));
    p.hands = "left";
    p.goTo(0, 0.9, 0.5);
    expect(at(p)).toEqual([3, 3]);
    p.correcting = true;
    p.goTo(0, 0.9, 0.5);
    expect(at(p)).toEqual([4, 0]);
    p.hands = "right";
    p.goTo(0, 0.1, 0.8);
    expect(at(p)).toEqual([3, 0]);
  });
});

describe("pages that are read while someone practises", () => {
  /** Page, bar on it and quarter of the current step, all from 0. */
  const place = (p: Practice) => {
    const bar = p.timeline.bars[p.step!.bar];
    return [p.piece.pages[bar.page].id, bar.barOnPage, (p.step!.from - bar.start) / 10080];
  };
  const [first, second, third] = piece([usual, usual], [usual, usual], [usual, usual]).pages;
  const gap = (number: number, before: number) => ({id: `page ${number}`, number, before});
  /** Page 1 of three, the others not ready. */
  const started = (settings = new Settings(none)) => practice({...piece(), pages: [first], gaps: [gap(2, 1), gap(3, 1)]}, settings);
  /** Page 1 read again, with these bars. */
  const again = (...bars: Bar[]) => ({...piece(bars).pages[0], picture: "same"});

  test("one that joins at the end changes nothing but the steps that follow", () => {
    const p = started();
    p.select(4);
    Object.assign(p, {hands: "right", tempo: 61, metronome: true, sound: false, pedal: false});
    p.loop = {from: 0, to: 1};
    const state = () => [place(p), p.place, p.loop, p.hands, p.instrumentShown, p.voice, p.tempo, p.metronome, p.sound, p.pedal, p.pedalRule, p.line];
    const before = state(), steps = p.steps.length;
    p.setPages([first, second], [gap(3, 2)]);
    expect(state()).toEqual(before);
    expect([p.steps.length, p.timeline.bars.length, p.piece.gaps]).toEqual([2 * steps, 4, [gap(3, 2)]]);
    p.loop = {from: 2, to: 9};
    expect(p.loop).toEqual({from: 2, to: 3});
  });

  test("one that joins before the place leaves it there, also if nobody has gone anywhere yet", () => {
    for (const steps of [0, 4]) {
      const p = practice({...piece(), pages: [second], gaps: [gap(1, 0)]});
      for (let i = 0; i < steps; i++) p.forward();
      p.loop = {from: 0, to: 1};
      const before = place(p);
      p.setPages([first, second]);
      expect([place(p), p.loop, p.loopPlaces.map(({page}) => page)]).toEqual([before, {from: 2, to: 3}, [1, 1]]);
    }
  });

  test("with an earlier page read again, step and loop stay on their page and bar", () => {
    const p = practice(piece([usual, usual], [usual, usual]));
    p.order = "repeats";
    p.select(10);
    p.loop = {from: 1, to: 2};
    for (const bars of [[usual, usual, usual], [usual, usual]]) {
      p.setPages([again(...bars), second]);
      expect([place(p), p.loop]).toEqual([["page 2", 1, 1], {from: 1, to: bars.length}]);
    }
  });

  test("on the page that is read again they stay too, or go to the nearest bar left", () => {
    const p = practice(piece([usual, usual, usual], [usual]));
    p.select(5);
    p.loop = {from: 1, to: 2};
    p.setPages([again(usual, usual), second]);
    expect([place(p), p.loop]).toEqual([["page 1", 1, 2], {from: 1, to: 1}]);
    p.setPages([again(usual), second]);
    expect([place(p), p.loop]).toEqual([["page 1", 0, 0], {from: 0, to: 0}]);
  });

  test("with a corrected page the place stays, and its notes are as corrected", () => {
    const p = practice(piece([usual, usual], [usual, usual])), [one, two] = p.piece.pages;
    p.select(4);
    const before = place(p), later = p.timeline.notes.at(-1);
    p.setPages([{...one, edits: [{when: 1, kind: "pitch", note: 0, step: "D", alter: 0, octave: 5}]}, two]);
    expect([p.timeline.notes[0].step, place(p)]).toEqual(["D", before]);
    expect(p.timeline.notes.at(-1)).toEqual(later);
    p.setPages([one, two]);
    expect(p.timeline.notes[0].step).toBe("C");
  });

  test("a bar that got shorter is not left for the next one", () => {
    const p = practice(piece([usual, usual])), short = first.xml.replace("<duration>3</duration>", "<duration>1</duration>");
    p.select(2);
    const cut = short.replace(/<backup>.*?<\/backup>.*?(?=<\/measure>)/, "");  // only quarters 0 and 1 are left in the first bar
    p.setPages([{...first, xml: cut}]);
    expect([p.timeline.bars[0].length / 10080, place(p)]).toEqual([2, ["page 1", 0, 0]]);
  });

  test("when their page is gone, they go to the next one, or else to the one before", () => {
    const p = practice(piece([usual, usual], [usual, usual], [usual, usual]));
    p.select(10);
    p.loop = {from: 3, to: 3};
    p.setPages([first, third]);
    expect([place(p), p.loop]).toEqual([["page 3", 0, 0], {from: 2, to: 2}]);
    p.setPages([first]);
    expect([place(p), p.loop]).toEqual([["page 1", 1, 0], {from: 1, to: 1}]);
  });

  test("pages in another order take the place along", () => {
    const p = practice(piece([usual, usual], [usual, usual]));
    p.select(4);
    p.loop = {from: 1, to: 2};
    p.setPages([second, first]);
    expect([place(p), p.loop]).toEqual([["page 1", 1, 1], {from: 0, to: 3}]);
  });

  test("a hand that turns out to be the voice is shown, so that the place isn't lost", () => {
    const one = (id: string, staves: number[]): Piece["pages"][number] => ({id, picture: "", layout: layout(1), xml: `<score-partwise>${staves.map((n, i) =>
      `<part id="P${i}"><measure><attributes><divisions>1</divisions><staves>${n}</staves></attributes>` + Array.from({length: n}, (_, staff) =>
        `<note><pitch><step>C</step><octave>4</octave></pitch><duration>4</duration><staff>${staff + 1}</staff></note>`).join("<backup><duration>4</duration></backup>") +
      "</measure></part>").join("")}</score-partwise>`});
    const song = one("a", [1, 2]), middle = one("b", [1]), end = one("c", [1, 2]);
    const p = practice({...piece(), pages: [song, middle]});
    p.select(1);
    expect([p.voice, p.step!.struck[0].row]).toEqual([false, "R"]);
    p.setPages([song, middle, end]);
    expect([place(p), p.voice, p.step!.struck[0].row]).toEqual([["b", 0, 0], true, "V1"]);

    const other = practice({...piece(), pages: [song, middle]});  // not on that page
    other.setPages([song, middle, end]);
    expect([place(other), other.voice]).toEqual([["a", 0, 0], false]);
  });

  test("what the tour has tried out is put back to the same place, though a page came before it", () => {
    const p = practice({...piece(), pages: [second], gaps: [gap(1, 0)]});
    p.select(4);
    p.loop = {from: 1, to: 1};
    const putBack = p.tryOut();
    p.select(0);
    p.loop = null;
    p.setPages([first, second]);
    putBack();
    expect([place(p), p.loop]).toEqual([["page 2", 1, 1], {from: 3, to: 3}]);
  });
});

describe("the instrument", () => {
  /** A piece whose pages are a staff with tablature, or without where `tab` is false. */
  const guitarPiece = (...tab: boolean[]): Piece => {
    const made = piece(...tab.map(() => [usual, usual]));
    made.pages.forEach((page, i) => {
      page.xml = page.xml.replaceAll("<staff>2</staff>", "<staff>1</staff>").replaceAll("<staves>2</staves>", "<staves>1</staves>");
      if (tab[i]) page.layout.tab = true;
    });
    return made;
  };

  test("a choice wins over the guess, and the guess isn't saved", () => {
    const settings = new Settings(none), p = practice(guitarPiece(false, true), settings);
    expect([p.instrument.id, p.soundId, practice(piece([usual])).instrument.id]).toEqual(["guitar", "clean", "piano"]);
    expect(settings.forPiece("made-up")).toEqual({});
    p.setInstrument("piano");
    expect(practice(guitarPiece(true), settings).instrument.id).toBe("piano");
  });

  test("a page that joins doesn't change it", () => {
    const p = practice(guitarPiece(false));
    p.setPages(guitarPiece(false, true).pages);
    expect(p.instrument.id).toBe("piano");
  });

  test("the guitar plays all hands without a pedal, and the piano gets its choices back", () => {
    const p = four();
    p.hands = "left";
    p.pedalRule = "bar";
    expect([p.rows, p.pedalSpans.length > 0]).toEqual([["L"], true]);
    p.setInstrument("guitar");
    expect([p.rows, p.pedalSpans]).toEqual([["R", "L"], []]);
    p.setInstrument("piano");
    expect([p.rows, p.hands, p.pedal, p.pedalRule]).toEqual([["L"], "left", true, "bar"]);
  });

  test("in a piece of single staves the guitar plays the lowest, and with the piano all are voices again", () => {
    const part = (id: string) => `<part id="${id}"><measure><note><pitch><step>C</step><octave>4</octave></pitch><duration>4</duration></note></measure></part>`;
    const voices = {...piece(), pages: [{id: "", picture: "", layout: layout(1), xml: `<score-partwise>${part("P1")}${part("P2")}</score-partwise>`}]};
    const settings = new Settings(none), p = practice(voices, settings);
    p.setInstrument("guitar");
    p.voice = false;
    expect([p.hasInstrument, p.instrumentShown, p.rows, practice(voices, settings).rows]).toEqual([true, true, ["R"], ["R"]]);
    p.setInstrument("piano");
    expect([p.hasInstrument, p.rows]).toEqual([false, ["V1", "V2"]]);
  });

  test("the sound is remembered for each instrument", () => {
    const settings = new Settings(none), p = practice(piece([usual]), settings);
    p.setInstrument("guitar");
    p.soundId = "crunch";
    p.setInstrument("piano");
    expect(p.soundId).toBe("upright");
    p.setInstrument("guitar");
    expect([p.soundId, practice(piece([usual]), settings).soundId]).toEqual(["crunch", "crunch"]);
  });

  test("what is tried out is put back", () => {
    const settings = new Settings(none), p = practice(piece([usual]), settings), putBack = p.tryOut();
    p.setInstrument("guitar");
    p.soundId = "crunch";
    putBack();
    expect([p.instrument.id, settings.forPiece("made-up")]).toEqual(["piano", {}]);
    p.setInstrument("guitar");
    expect(p.soundId).toBe("clean");
  });
});

test("the band is on the staff of the chosen hand, or on both", () => {
  const made = piece([usual, usual, usual, usual]), staves = [{top: 0.1, bottom: 0.22}, {top: 0.19, bottom: 0.3}];
  made.pages[0].layout.systems[0].staves = staves;
  const p = practice(made), bands = () => p.bands.map(({top, bottom}) => [top, bottom]);
  expect(bands()).toEqual([[0.1, 0.3]]);
  p.hands = "right";
  expect(bands()).toEqual([[0.1, 0.22]]);
  p.hands = "left";
  expect(bands()).toEqual([[0.19, 0.3]]);
  expect(p.line).toMatchObject({top: 0.1, bottom: 0.3});  // the sheet doesn't jump
  p.instrumentShown = false;
  expect(bands()).toEqual([[0.1, 0.3]]);
  p.instrumentShown = true;
  p.select(p.steps.findIndex(step => step.bar === 2));  // nobody knows where the staves of this line are
  expect(bands()).toEqual([[0.4, 0.6]]);
});

test("a rest of all that is shown is a step of its own, to start on, to step to and to tap", () => {
  const p = practice(piece([{R: [0, 1], L: [2]}, usual])), seen = () => [...at(p)!, p.step!.struck.length, p.place!.step];
  expect(seen()).toEqual([0, 0, 1, 1]);
  p.hands = "left";
  expect(seen()).toEqual([0, 0, 0, null]);
  p.forward();
  expect(seen()).toEqual([0, 1, 0, null]);
  p.forward();
  expect(seen()).toEqual([0, 2, 1, 1]);
  p.back();
  expect(seen()).toEqual([0, 1, 0, null]);
  p.goTo(0, p.steps[0].x, 0.2);
  expect(seen()).toEqual([0, 0, 0, null]);
  p.correcting = true;  // there only notes can be picked
  expect(p.steps.every(step => step.struck.length)).toBe(true);
});
