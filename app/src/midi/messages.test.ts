import {expect, test} from "vitest";
import {keyEventOf} from "./messages.ts";

const read = (...bytes: number[]) => keyEventOf(new Uint8Array(bytes), 5);

test("keys go down and up on every channel, and a press without force is a release", () => {
  for (let channel = 0; channel < 16; channel++) {
    expect(read(0x90 + channel, 60, 64)).toEqual({kind: "down", midi: 60, time: 5});
    expect(read(0x80 + channel, 60, 0)).toEqual({kind: "up", midi: 60, time: 5});
  }
  expect(read(0x90, 60, 0)).toEqual({kind: "up", midi: 60, time: 5});
});

test("the sustain pedal is down from the middle on", () => {
  expect([127, 64, 63, 0].map(value => read(0xB0, 64, value))).toEqual([true, true, false, false].map(down => ({kind: "pedal", down, time: 5})));
});

test("everything else means nothing here", () => {
  expect([read(0xFE), read(0xF8), read(0xB0, 1, 9), read(0xE0, 0, 64), read(0x90, 60), read()]).toEqual(Array(6).fill(null));
});
