import {describe, expect, test, vi} from "vitest";
import {userEvent} from "vitest/browser";
import {AudioOutput, Mixer, loadSounds, type Sounds} from "./audio.ts";

const RATE = 44100;

/** What two seconds sound like, as samples. `later` is done after half a second. */
async function listen(sounds: Sounds, plan: (mixer: Mixer) => void, later?: (mixer: Mixer) => void) {
  const context = new OfflineAudioContext(1, 2 * RATE, RATE), mixer = new Mixer(context, sounds);
  plan(mixer);
  if (later) void context.suspend(0.5).then(() => { later(mixer); return context.resume(); });
  return (await context.startRendering()).getChannelData(0);
}
const loudest = (samples: Float32Array, from: number, to: number) =>
  samples.subarray(from * RATE, to * RATE).reduce((most, value) => Math.max(most, Math.abs(value)), 0);

/** How strong a frequency is. */
function strength(samples: Float32Array, frequency: number) {
  let re = 0, im = 0;
  samples.forEach((value, i) => {
    re += value * Math.cos(2 * Math.PI * frequency * i / RATE);
    im += value * Math.sin(2 * Math.PI * frequency * i / RATE);
  });
  return Math.hypot(re, im);
}

test("without the recordings a simple tone stands in, for notes and clicks", async () => {
  const missing = loadSounds("/not-there/");
  await missing.loaded;
  expect(missing).toMatchObject({piano: undefined, wood: undefined});
  const samples = await listen(missing, mixer => { mixer.note(69, 0.5, 0.3); mixer.click(true, 1.5); });
  expect(loudest(samples, 0, 0.5)).toBe(0);
  expect(loudest(samples, 0.5, 0.8)).toBeGreaterThan(0.05);
  expect(loudest(samples, 1.5, 1.6)).toBeGreaterThan(0.05);
});

test("a recording serves its neighbours at their own pitch", async () => {
  const sounds = loadSounds("/sounds/");
  await sounds.loaded;
  expect([sounds.piano?.length, !!sounds.wood]).toEqual([26, true]);
  const samples = await listen(sounds, mixer => mixer.note(70, 0, 1));  // from the recording of 69
  expect(strength(samples, 466.16)).toBeGreaterThan(5 * strength(samples, 440));
});

test("silence ends what sounds and what is planned", async () => {
  const silence = (mixer: Mixer) => mixer.silence();
  const sounding = await listen({}, mixer => mixer.note(60, 0, 2), silence);
  expect(loudest(sounding, 0.3, 0.5)).toBeGreaterThan(0.01);
  expect(loudest(sounding, 1, 2)).toBeLessThan(0.001);
  const planned = await listen({}, mixer => { mixer.note(64, 0.52, 1); mixer.click(false, 0.54); }, silence);
  expect(loudest(planned, 0, 2)).toBe(0);
});

test("what rings on can be cut at a time", async () => {
  const samples = await listen({}, mixer => mixer.note(60, 0, 1.9), mixer => mixer.cut(0.8));
  expect(loudest(samples, 0.6, 0.7)).toBeGreaterThan(0.005);
  expect(loudest(samples, 0.9, 2)).toBeLessThan(0.002);
});

test("silence never makes a simple tone louder", async () => {
  const samples = await listen({}, mixer => mixer.note(69, 0, 0.6), mixer => mixer.silence());
  expect(loudest(samples, 0.49, 0.5)).toBeGreaterThan(0);
  expect(loudest(samples, 0.505, 0.52)).toBeLessThanOrEqual(loudest(samples, 0.49, 0.5));
});

describe("when the tempo changes, a note that rings on ends later or sooner", () => {
  // a steady tone, so that only the release makes it quieter
  const steady = new AudioBuffer({length: 3 * RATE, sampleRate: RATE});
  steady.getChannelData(0).forEach((_, i, data) => { data[i] = Math.sin(2 * Math.PI * 440 * i / RATE); });
  const recorded: Sounds = {piano: [{midi: 69, buffer: steady}]};

  // the simple tone is quiet as soon as it ends, the recording fades out
  test.each([["a recording", recorded, 1.3], ["a simple tone", {}, 1.05]])("%s", async (_, sounds, late) => {
    const ending = (length: number, factor: number) =>
      listen(sounds, mixer => mixer.note(69, 0, length), mixer => mixer.stretch(0.6, factor));
    const usual = await ending(1, 1), longer = await ending(1, 2), shorter = await ending(1.8, 0.25);  // to 1, 1.4 and 0.9
    expect(loudest(longer, late, late + 0.1)).toBeGreaterThan(2 * loudest(usual, late, late + 0.1));
    expect(loudest(shorter, 1.65, 2)).toBeLessThan(0.002);
  });

  test("but not one that is over by then", async () => {
    const samples = await listen(recorded, mixer => mixer.note(69, 0.45, 0.1), mixer => mixer.stretch(0.6, 6));
    expect(loudest(samples, 1.5, 2)).toBeLessThan(0.001);
  });
});

test("notes and clicks have a volume each", async () => {
  const samples = await listen({}, mixer => { mixer.volume(false, true); mixer.note(60, 0, 1); mixer.click(false, 1.5); });
  expect(loudest(samples, 0, 1.4)).toBe(0);
  expect(loudest(samples, 1.5, 1.7)).toBeGreaterThan(0.05);
});

test("the clock runs evenly before there is sound, and on as it starts", async () => {
  const out = new AudioOutput("/not-there/"), before = performance.now() / 1000, start = out.now();
  const strayed = () => Math.abs((out.now() - start) - (performance.now() / 1000 - before));
  const pause = () => new Promise(done => setTimeout(done, 50));
  out.volume(true, true);
  out.note({at: 0, until: 1, midi: 60}, start);
  out.silence();
  await pause();
  expect(strayed()).toBeLessThan(0.01);

  const button = document.body.appendChild(document.createElement("button"));
  await userEvent.click(button);  // without it the browser allows no sound
  button.remove();
  await out.ready();
  for (let i = 0; i < 3; i++) {
    await pause();
    expect(strayed()).toBeLessThan(0.04);  // the audio clock moves in small jumps
  }
  const close = vi.spyOn(AudioContext.prototype, "close");
  out.close();
  await close.mock.results[0].value;
  expect((close.mock.contexts[0] as AudioContext).state).toBe("closed");
  close.mockRestore();
  out.note({at: 0, until: 1, midi: 60}, out.now());  // nothing to hear, but no harm
});
