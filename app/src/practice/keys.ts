// The keys of the practice screen.
import type {PlayAlong} from "../along/along.svelte.ts";
import type {Player} from "../player/player.svelte.ts";
import type {Editing} from "./editing.svelte.ts";
import type {Practice} from "./practice.svelte.ts";

type Action = (p: Practice, player: Player, editing: Editing, along: PlayAlong) => void;

const forward: Action = (_, player) => player.forward();
const back: Action = (_, player) => player.back();
const STEPS: Partial<Record<string, Action>> = {ArrowRight: forward, PageDown: forward, ArrowLeft: back, PageUp: back};

const SWITCHES: Partial<Record<string, Action>> = {
  " ": (_, player) => { if (player.playing) player.pause(); else void player.play(); },
  l: p => p.toggleLoop(),
  h: p => { if (p.instrumentShown && p.instrument.hands) p.nextHands(); },
  k: p => { if (p.hasInstrument) p.instrumentShown = !p.instrumentShown; },
  v: p => { if (p.hasVoice && !p.lines.length) p.voice = !p.voice; },
  m: p => { p.sound = !p.sound; },
  t: p => { p.metronome = !p.metronome; },
  p: p => { if (p.instrument.pedal) p.pedal = !p.pedal; },
  a: (_, __, ___, along) => { along.on = !along.on; },
  e: (_, __, editing) => { editing.on = !editing.on; },
};

/** 1 to 9 for the lines of a sheet with tablature. */
const lineSwitch = (key: string): Action | undefined => /^[1-9]$/.test(key) ? p => {
  const line = p.lines.find(({number}) => number === Number(key));
  if (line) p.toggleLine(line.line);
} : undefined;

const CORRECTING: Partial<Record<string, Action>> = {
  ArrowUp: (_, __, editing) => editing.stepBy(1),
  ArrowDown: (_, __, editing) => editing.stepBy(-1),
  Delete: (_, __, editing) => editing.remove(),
  Escape: (_, __, editing) => { editing.on = false; },
};
const undo: Action = (_, __, editing) => editing.undo();
const HELD = new Set([...Object.keys(STEPS), "ArrowUp", "ArrowDown"]);  // go on while the key is down

/** What a key does here, or nothing if the browser needs it itself. */
function actionOf(e: KeyboardEvent, correcting: boolean): Action | undefined {
  const isUndo = correcting && (e.ctrlKey || e.metaKey) && !e.altKey && !e.shiftKey && e.key.toLowerCase() === "z";
  if ((e.ctrlKey || e.altKey || e.metaKey) && !isUndo || document.querySelector("dialog[open], [role=menu]:popover-open")) return;
  const at = e.target instanceof HTMLElement ? e.target : null;
  if (at?.isContentEditable || at?.matches("input:not([type=range]), textarea")) return;
  if (isUndo) return undo;
  const step = STEPS[e.key], action = step ?? (correcting ? CORRECTING[e.key] : undefined) ?? SWITCHES[e.key.toLowerCase()] ?? lineSwitch(e.key);
  if (step ? at?.matches("input, select") : e.key === " " && at?.matches("select")) return;  // a slider or list uses these keys itself
  return action;
}

export const practiceKey = (e: KeyboardEvent) => actionOf(e, false) !== undefined;

/** For `keydown` and `keyup`. */
export function onKey(e: KeyboardEvent, p: Practice, player: Player, editing: Editing, along: PlayAlong): void {
  const action = actionOf(e, editing.on);
  if (!action) return;
  e.preventDefault();  // else the sheet scrolls, or a focused button is pressed: in Firefox only when the key goes up
  if (e.type === "keydown" && (HELD.has(e.key) || !e.repeat)) action(p, player, editing, along);
}
