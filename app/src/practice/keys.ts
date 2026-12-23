// The keys of the practice screen.
import type {Player} from "../player/player.svelte.ts";
import type {Practice} from "./practice.svelte.ts";

type Action = (p: Practice, player: Player) => void;

const forward: Action = (_, player) => player.forward();
const back: Action = (_, player) => player.back();
const STEPS: Partial<Record<string, Action>> = {ArrowRight: forward, PageDown: forward, ArrowLeft: back, PageUp: back};

const SWITCHES: Partial<Record<string, Action>> = {
  " ": (_, player) => { if (player.playing) player.pause(); else void player.play(); },
  l: p => p.toggleLoop(),
  h: p => { if (p.piano) p.nextHands(); },
  k: p => { p.piano = !p.piano; },
  v: p => { if (p.hasVoice) p.voice = !p.voice; },
  m: p => { p.sound = !p.sound; },
  t: p => { p.metronome = !p.metronome; },
  p: p => { p.pedal = !p.pedal; },
};

/** For `keydown` and `keyup`. */
export function onKey(e: KeyboardEvent, p: Practice, player: Player): void {
  if (e.ctrlKey || e.altKey || e.metaKey || document.querySelector("dialog[open]")) return;
  const at = e.target instanceof HTMLElement ? e.target : null;
  if (at?.isContentEditable || at?.matches("input:not([type=range]), textarea")) return;
  const step = STEPS[e.key], action = step ?? SWITCHES[e.key.toLowerCase()];
  if (!action) return;
  if (step ? at?.matches("input, select") : e.key === " " && at?.matches("select")) return;  // a slider or list uses these keys itself
  e.preventDefault();  // else the sheet scrolls, or a focused button is pressed: in Firefox only when the key goes up
  if (e.type === "keydown" && (step || !e.repeat)) action(p, player);
}
