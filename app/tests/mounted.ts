// For the unit tests: one component on its own in the page, and a step for it to show.
import {mount, unmount, type Component} from "svelte";
import {onTestFinished} from "vitest";
import type {Note} from "../src/score/types.ts";
import type {Step} from "../src/timeline/steps.ts";
import type {TimedNote} from "../src/timeline/timeline.ts";
import "../src/theme.css";

export function mounted<Props extends Record<string, any>>(component: Component<Props>, props: Props): HTMLElement {
  const target = document.body.appendChild(document.createElement("div"));
  const shown = mount(component, {target, props});
  onTestFinished(async () => {
    await unmount(shown);
    target.remove();
  });
  return target;
}

const timed = (notes: Note[]): TimedNote[] => notes.map(note => ({...note, start: 0, end: note.length, struck: true}));

export const stepWith = ({struck = [], held = [], grace = []}: {struck?: Note[]; held?: Note[]; grace?: Note[]}): Step =>
  ({at: 0, bar: 0, pass: 0, from: 0, x: 0.5, struck: timed(struck), held: timed(held), grace: timed(grace)});
