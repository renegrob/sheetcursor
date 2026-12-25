import {afterEach, expect, test, vi} from "vitest";
import {Midi} from "./midi.svelte.ts";

/** A computer with keyboards that can be plugged in and out. */
class Computer {
  inputs = new Map<string, {id: string; name: string; state: string; onmidimessage: ((event: object) => void) | null}>();
  onstatechange: (() => void) | null = null;
  asked: unknown[][] = [];
  answers: ("yes" | "no")[] = [];
  constructor(...names: string[]) {
    for (const name of names) this.plug(name);
    vi.stubGlobal("navigator", {requestMIDIAccess: async (...options: unknown[]) => {
      this.asked.push(options);
      if (this.answers.shift() === "no") throw new DOMException("", "NotAllowedError");
      return this;
    }});
  }
  plug(name: string) { this.inputs.set(name, {id: name, name, state: "connected", onmidimessage: null}); this.onstatechange?.(); }
  unplug(name: string) { this.inputs.get(name)!.state = "disconnected"; this.onstatechange?.(); }
  send(name: string, ...bytes: number[]) { this.inputs.get(name)!.onmidimessage?.({data: new Uint8Array(bytes), timeStamp: 1}); }
}
function listening() {
  const midi = new Midi(), heard: (string | number | boolean)[] = [];
  midi.listen(event => heard.push(event.kind === "pedal" ? `pedal ${event.down}` : `${event.kind} ${event.midi}`));
  return {midi, heard, all: () => heard.splice(0)};
}
afterEach(() => { vi.unstubAllGlobals(); });

test("only a browser with MIDI can do it", () => {
  vi.stubGlobal("navigator", {});
  expect(Midi.possible).toBe(false);
  new Computer();
  expect(Midi.possible).toBe(true);
});

test("Linux's own port is no keyboard, and one that is connected later is found", async () => {
  const computer = new Computer("Midi Through Port-0"), {midi, all} = listening();
  expect(midi.state).toBe("off");
  const started = midi.start();
  expect(midi.state).toBe("asking");
  await Promise.all([started, midi.start()]);
  expect([midi.state, midi.names, computer.asked]).toEqual(["none", [], [[]]]);
  computer.plug("Piano");
  expect([midi.state, midi.names]).toEqual(["ready", ["Piano"]]);
  computer.send("Piano", 0x90, 60, 64);
  computer.send("Midi Through Port-0", 0x90, 62, 64);
  expect(all()).toEqual(["down 60"]);
});

test("when a keyboard goes, its keys and its pedal go up", async () => {
  const computer = new Computer("Piano"), {midi, all} = listening();
  await midi.start();
  computer.send("Piano", 0x90, 60, 64);
  computer.send("Piano", 0xB0, 64, 127);
  expect([midi.pedal, all()]).toEqual([true, ["down 60", "pedal true"]]);
  computer.unplug("Piano");
  expect([midi.state, midi.pedal, all()]).toEqual(["none", false, ["up 60", "pedal false"]]);
});

test("a key that is down on two keyboards or channels counts once, and is up when both let go", async () => {
  const computer = new Computer("One", "Two"), {midi, all} = listening();
  await midi.start();
  computer.send("One", 0x90, 60, 64);
  computer.send("Two", 0x90, 60, 64);
  expect(all()).toEqual(["down 60"]);
  computer.send("One", 0x80, 60, 0);
  expect(all()).toEqual([]);
  computer.unplug("Two");
  expect(all()).toEqual(["up 60"]);
  for (const status of [0x90, 0x91, 0x80, 0x81]) computer.send("One", status, 62, 64);  // a keyboard that layers two sounds
  expect(all()).toEqual(["down 62", "up 62"]);
});

test("after a refusal it asks again, and once closed nothing is heard", async () => {
  const computer = new Computer("Piano"), {midi, all} = listening();
  computer.answers = ["no"];
  await midi.start();
  expect(midi.state).toBe("refused");
  await midi.start();
  expect(midi.state).toBe("ready");
  computer.send("Piano", 0x90, 60, 64);
  midi.close();
  computer.send("Piano", 0x90, 62, 64);
  computer.plug("Other");
  expect([all(), midi.state]).toEqual([["down 60", "up 60"], "off"]);
  await midi.start();
  expect([midi.state, computer.asked.length]).toEqual(["ready", 2]);  // allowed already
});

test("closed while the browser still asks, it stays off", async () => {
  new Computer("Piano");
  const {midi} = listening(), started = midi.start();
  midi.close();
  await started;
  expect(midi.state).toBe("off");
});
