// The topics of the tour: what the card says, and a demonstration with the same methods the controls call.
import {Midi} from "../midi/midi.svelte.ts";
import type {Player} from "../player/player.svelte.ts";
import type {Editing} from "../practice/editing.svelte.ts";
import {tiny} from "../practice/phone.ts";
import type {Practice} from "../practice/practice.svelte.ts";
import {TICKS} from "../score/types.ts";
import {english} from "../text/english.ts";

type Wait = (seconds: number) => Promise<void>;

export interface Topic {
  id: string;
  title: string;  // English, for t()
  text: string;
  target: string;  // the control it points at, as a data-tour name
  fits?(p: Practice): boolean;  // left out if false
  /** The demonstration, at most 8 seconds. It may be ended at any `wait`, so it must not wait for anything else. */
  show(p: Practice, player: Player, wait: Wait, press: (control: string) => void, editing: Editing): Promise<void>;
}

const onKeyboard = (p: Practice) => p.instrument.view === "keyboard", onNeck = (p: Practice) => p.instrument.view === "neck";
const canPlayAlong = () => Midi.possible && !tiny.current;
const has = (p: Practice, hand: "R" | "L") => p.timeline.notes.some(note => note.row === hand);

/** Shows the instrument for two steps. */
async function showNotes(p: Practice, player: Player, wait: Wait) {
  roomForSteps(p, 2);
  p.instrumentShown = true;
  for (let i = 0; i < 2; i++) {
    await wait(1.4);
    player.forward();
  }
}

/** Hides the instrument, and shows it again. */
async function showRoom(p: Practice, wait: Wait, press: (control: string) => void) {
  ready(p);
  p.instrumentShown = true;
  for (const shown of [false, true]) {
    await wait(1.2);
    press("instrument");
    p.instrumentShown = shown;
  }
}

/** Without a loop, and with something to see. */
function ready(p: Practice) {
  p.loop = null;
  if (!p.step) p.hands = "both";
  if (!p.step) p.voice = true;
}

/** Stays at the current place, or goes to the start if fewer than `count` steps follow. */
function roomForSteps(p: Practice, count: number) {
  ready(p);
  if (p.index + count >= p.steps.length) p.select(0);
}

/** Goes to a bar, or the next one with a note. */
function toBar(p: Practice, bar: number) {
  const pass = p.step?.pass;
  const same = p.steps.findIndex(step => step.bar === bar && step.pass === pass);
  p.select(same >= 0 ? same : p.steps.findIndex(step => step.bar >= bar));
}

/** Goes to the start of the current bar, or of the piece if fewer than `count` bars are left; not to an upbeat.
    Returns the quarters in those bars. */
function roomForBars(p: Practice, count: number): number {
  ready(p);
  const {bars} = p.timeline, first = bars[0].number === 0 && bars.length > count ? 1 : 0;
  const here = Math.max(p.step?.bar ?? 0, first), bar = here + count > bars.length ? first : here;
  toBar(p, bar);
  return bars.slice(bar, bar + count).reduce((sum, {length}) => sum + length, 0) / TICKS;
}

/** Starts to play, and goes on once the first note is there: the sound may take a while. */
async function begin(player: Player, wait: Wait) {
  let begun = false;
  void player.play().then(() => { begun = true; });
  do await wait(0.05); while (!begun);
}

const secondsOf = (p: Practice, quarters: number) => quarters * 60 / p.tempo - 0.05;  // ends before the next note

export const TOPICS: Topic[] = [
  {
    id: "place", target: "place",
    title: english("Your place on the sheet"),
    text: english("The yellow band shows where you are. Tap anywhere on the sheet to go there."),
    async show(p, player, wait) {
      roomForSteps(p, 3);
      for (let i = 0; i < 3; i++) {
        await wait(1);
        player.forward();
      }
      await wait(1.3);
      const here = p.step?.bar ?? 0, bars = p.steps.filter(step => step.bar !== here);
      const other = bars.find(step => step.bar >= here + 2) ?? bars[0];
      if (!other) return;
      const {page, top, bottom} = p.lineOf(other.bar);
      p.goTo(page, other.x, (top + bottom) / 2);
    },
  },
  {
    id: "steps", target: "steps",
    title: english("Step by step"),
    text: english("Go from note to note with these buttons or the arrow keys. Each step sounds once."),
    async show(p, player, wait, press) {
      roomForSteps(p, 3);
      for (let i = 0; i < 3; i++) {
        await wait(0.9);
        press("forward");
        player.forward();
      }
      await wait(1.3);
      press("back");
      player.back();
    },
  },
  {
    id: "notes", target: "notes",
    title: english("Note names and keys"),
    text: english("Here you see which notes to play, and where they are on the piano. Each hand has its own colour."),
    fits: onKeyboard,
    show: showNotes,
  },
  {
    id: "neck", target: "notes",
    title: english("Note names and places"),
    text: english("Here you see which notes to play, and where to press. The rings are other places for the same notes."),
    fits: onNeck,
    show: showNotes,
  },
  {
    id: "play", target: "play",
    title: english("Play"),
    text: english("Listen to the piece while the band moves along. The space bar plays and pauses too."),
    async show(p, player, wait, press) {
      const quarters = roomForBars(p, 2);
      await wait(0.6);
      press("play");
      await begin(player, wait);
      await wait(Math.min(secondsOf(p, quarters), 6));
      press("play");
      player.pause();
    },
  },
  {
    id: "tempo", target: "tempo",
    title: english("Tempo and metronome"),
    text: english("Slow the piece down with the slider. The metronome clicks on every beat while it plays."),
    async show(p, player, wait, press) {
      roomForBars(p, 4);
      p.metronome = false;
      await wait(0.6);
      press("metronome");
      p.metronome = true;
      await begin(player, wait);
      await wait(2);
      const slower = (Math.max(p.tempo * 0.6, p.slowest) - p.tempo) / 4;
      for (let i = 0; i < 4; i++) {
        p.tempo += slower;
        await wait(0.15);
      }
      await wait(3);
      player.pause();
    },
  },
  {
    id: "hands", target: "hands",
    title: english("Left, both, right"),
    text: english("Practise one hand alone, or both together. Only the chosen hand is shown and played."),
    fits: p => p.instrument.hands && has(p, "R") && has(p, "L"),
    async show(p, _player, wait, press) {
      ready(p);
      p.instrumentShown = true;
      p.hands = "both";
      const together = p.steps.findIndex((step, i) => i >= p.index && ["R", "L"].every(hand => step.struck.some(note => note.row === hand)));
      p.select(together);
      for (const hands of ["left", "both", "right"] as const) {
        await wait(1);
        press(hands);
        p.hands = hands;
      }
      await wait(1);
    },
  },
  {
    id: "voice", target: "voice",
    title: english("Voice"),
    text: english("If the sheet has a part to sing, this button shows it in a row of its own."),
    fits: p => p.hasVoice && !p.lines.length,
    async show(p, _player, wait, press) {
      ready(p);
      for (const shown of [true, false]) {
        press("voice");
        p.voice = shown;
        await wait(2);
      }
    },
  },
  {
    id: "loop", target: "loop",
    title: english("Practise a passage"),
    text: english("Repeat a few bars until you know them well. You choose the first and the last one."),
    async show(p, player, wait, press) {
      const quarters = roomForBars(p, 2);
      p.tempo = Math.max(p.tempo, quarters * 60 / 4.5);  // else a slow piece would not come round in time
      press("loop-button");
      p.toggleLoop();
      await wait(0.8);
      press("play");
      await begin(player, wait);
      await wait(secondsOf(p, quarters) + 1);
      player.pause();
    },
  },
  {
    id: "pedal", target: "pedal",
    title: english("Sustain pedal"),
    text: english("With the pedal the notes ring on, as on a piano. You hear the same bar without it, then with it. The arrow sets when it changes."),
    fits: p => p.instrument.pedal && (has(p, "R") || has(p, "L")),  // it holds no voice
    async show(p, player, wait, press) {
      roomForBars(p, 1);
      const {bars, pedal} = p.timeline;
      const bar = pedal ? bars.findIndex(({start, length}) => start + length > pedal[0][0]) : p.step?.bar ?? 0;  // the first with a mark
      if (pedal) p.hands = "both";
      for (const down of [false, true]) {
        toBar(p, bar);
        if (p.pedal !== down) press("pedal");
        p.pedal = down;
        await wait(0.6);
        await begin(player, wait);
        await wait(Math.min(secondsOf(p, bars[bar].length / TICKS), 2.5));
        player.pause();
      }
    },
  },
  {
    id: "along", target: "along",
    title: english("Play along"),
    text: english("Connect a MIDI keyboard, and the app hears what you play: the band waits until you have pressed the right keys. The browser asks you for permission first."),
    fits: p => canPlayAlong() && onKeyboard(p) && p.hasInstrument,
    async show(p, _player, wait) {  // only words: a demonstration would make the browser ask
      ready(p);
      p.instrumentShown = true;
      await wait(1);
    },
  },
  {
    id: "room", target: "instrument",
    title: english("More room for the sheet"),
    text: english("Hide the names and the keyboard when you no longer need them. The sheet gets the space."),
    fits: p => p.hasInstrument && onKeyboard(p),
    show: (p, _player, wait, press) => showRoom(p, wait, press),
  },
  {
    id: "neck room", target: "instrument",
    title: english("More room for the sheet"),
    text: english("Hide the names and the neck when you no longer need them. The sheet gets the space. The arrow leads to other instruments and sounds."),
    fits: p => p.hasInstrument && onNeck(p),
    show: (p, _player, wait, press) => showRoom(p, wait, press),
  },
  {
    id: "correcting", target: "correct",
    title: english("Correct notes"),
    text: english("If a note is wrong, press the pencil. Then choose the note, and change it with the instrument, the arrow keys or the buttons below. Each change can be undone."),
    async show(p, player, wait, press, editing) {
      roomForSteps(p, 1);
      await wait(0.8);
      press("correct");
      editing.on = true;
      await wait(2);
      player.forward();
      await wait(2);
      press("correct");
      editing.on = false;
    },
  },
  {
    id: "keys", target: "settings",
    title: english("Settings and keys"),
    text: english("Choose note names, playing order and language here. The main keys: arrows step, space plays, L loops, H changes hands."),
    async show(_p, _player, wait, press) {
      await wait(0.8);
      press("settings");
    },
  },
  {
    id: "add", target: "library",
    title: english("Your own sheet music"),
    text: english("This button leads to the library. There you add photos, pictures and PDFs with “Add sheet music”."),
    async show(_p, _player, wait, press) {
      await wait(0.8);
      press("library");
    },
  },
];

/** What the tour shows with the example, which is for the piano and has no voice. For where the example isn't open yet. */
export const EXAMPLE_TOPICS = TOPICS.filter(({id}) => !["voice", "neck", "neck room"].includes(id) && (id !== "along" || canPlayAlong()));
