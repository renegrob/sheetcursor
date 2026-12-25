import {describe, expect, onTestFinished, test, vi} from "vitest";
import {userEvent} from "vitest/browser";
import type {SoundId} from "../instruments/instruments.ts";
import {AudioOutput, Mixer} from "./audio.ts";
import {Recordings, type Sounds} from "./recordings.ts";
import {VOICINGS} from "./voicings.ts";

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

async function recorded(...sounds: SoundId[]) {
  const recordings = new Recordings("/sounds/");
  expect(await Promise.all(sounds.map(sound => recordings.load(sound)))).not.toContain(false);
  return recordings.loaded;
}

test("without the recordings a simple tone stands in, for notes and clicks", async () => {
  const missing = new Recordings("/not-there/");
  expect([await missing.load("upright"), await missing.loadWood(), missing.loaded]).toEqual([false, false, {}]);
  const samples = await listen(missing.loaded, mixer => { mixer.note(69, 0.5, 0.3); mixer.click(true, 1.5); });
  expect(loudest(samples, 0, 0.5)).toBe(0);
  expect(loudest(samples, 0.5, 0.8)).toBeGreaterThan(0.05);
  expect(loudest(samples, 1.5, 1.6)).toBeGreaterThan(0.05);
});

test("a recording serves its neighbours at their own pitch", async () => {
  const sounds = await recorded("upright");
  expect(sounds.upright).toHaveLength(26);
  const samples = await listen(sounds, mixer => mixer.note(70, 0, 1));  // from the recording of 69
  expect(strength(samples, 466.16)).toBeGreaterThan(5 * strength(samples, 440));
});

describe("the guitar", () => {
  const RIFF = [[40, 47, 52], [43, 50, 55], [45, 52, 57], [64], [67], [71]];
  const riff = (sound: SoundId) => (mixer: Mixer) => {
    mixer.use(sound);
    RIFF.forEach((chord, i) => { for (const midi of chord) mixer.note(midi, i * 0.3, 0.3); });
  };
  const level = (samples: Float32Array) => 10 * Math.log10(samples.reduce((sum, value) => sum + value ** 2, 0) / samples.length);

  test("is as loud as the piano, clean and crunch", async () => {
    const sounds = await recorded("upright", "clean", "crunch"), [piano, clean, crunch] = await Promise.all((["upright", "clean", "crunch"] as const)
      .map(async sound => level(await listen(sounds, riff(sound)))));
    expect([clean - piano, crunch - piano].map(more => Math.round(more) || 0)).toEqual([0, 0]);
  });

  test("growls only with crunch: two notes make a third one, as low as they are apart", async () => {
    const sounds = await recorded("clean", "crunch"), growl = async (sound: SoundId) => {
      const samples = await listen(sounds, mixer => { mixer.use(sound); mixer.note(52, 0, 1.5); mixer.note(59, 0, 1.5); });
      return strength(samples, 246.94 - 164.81) / strength(samples, 164.81);
    };
    expect(await growl("crunch")).toBeGreaterThan(5 * await growl("clean"));
  });

  test("a change of the sound ends the note before softly, and leaves the clicks", async () => {
    const plan = (mixer: Mixer) => { mixer.note(60, 0, 1.9); mixer.click(true, 1.5); };
    const samples = await listen(await recorded("upright"), plan, mixer => mixer.use("clean"));
    expect(loudest(samples, 0.5, 0.52)).toBeGreaterThan(0.5 * loudest(samples, 0.45, 0.5));
    expect(loudest(samples, 1.4, 1.5)).toBeLessThan(0.002);
    expect(loudest(samples, 1.5, 1.6)).toBeGreaterThan(0.05);
  });
});

describe("the recordings of a sound", () => {
  test("have the size that the menu tells", async () => {
    for (const [sound, {folder, size}] of Object.entries(VOICINGS).filter(([, {size}]) => size)) {
      const list: {file: string}[] = await (await fetch(`/sounds/${folder}sounds.json`)).json();
      const sizes = await Promise.all(list.map(async ({file}) => (await (await fetch(`/sounds/${folder}${file}`)).blob()).size));
      expect([sound, (sizes.reduce((a, b) => a + b) / 1e6).toFixed(1)]).toEqual([sound, size!.toFixed(1)]);
    }
  });

  test("are all there or none, asked for once, and again after a failure", async () => {
    const real = fetch, asked: string[] = [];
    let broken = true;
    const spy = vi.spyOn(window, "fetch").mockImplementation((address, init) => {
      asked.push(String(address));
      return broken && String(address).endsWith("64.flac") ? Promise.reject(new TypeError()) : real(address, init);
    });
    onTestFinished(() => spy.mockRestore());
    const recordings = new Recordings("/sounds/");
    expect([await recordings.load("clean"), recordings.loaded]).toEqual([false, {}]);
    broken = false;
    expect([await recordings.load("clean"), recordings.loaded.clean?.length]).toEqual([true, 12]);
    const count = asked.length;
    await recordings.load("clean");
    expect(asked).toHaveLength(count);
  });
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
  const held: Sounds = {upright: [{midi: 69, buffer: steady}]};

  // the simple tone is quiet as soon as it ends, the recording fades out
  test.each([["a recording", held, 1.3], ["a simple tone", {}, 1.05]])("%s", async (_, sounds, late) => {
    const ending = (length: number, factor: number) =>
      listen(sounds, mixer => mixer.note(69, 0, length), mixer => mixer.stretch(0.6, factor));
    const usual = await ending(1, 1), longer = await ending(1, 2), shorter = await ending(1.8, 0.25);  // to 1, 1.4 and 0.9
    expect(loudest(longer, late, late + 0.1)).toBeGreaterThan(2 * loudest(usual, late, late + 0.1));
    expect(loudest(shorter, 1.65, 2)).toBeLessThan(0.002);
  });

  test("but not one that is over by then", async () => {
    const samples = await listen(held, mixer => mixer.note(69, 0.45, 0.1), mixer => mixer.stretch(0.6, 6));
    expect(loudest(samples, 1.5, 2)).toBeLessThan(0.001);
  });
});

test("notes and clicks have a volume each", async () => {
  const samples = await listen({}, mixer => { mixer.volume(false, true); mixer.note(60, 0, 1); mixer.click(false, 1.5); });
  expect(loudest(samples, 0, 1.4)).toBe(0);
  expect(loudest(samples, 1.5, 1.7)).toBeGreaterThan(0.05);
});

/** Without a click the browser allows no sound. */
async function clickSomewhere() {
  const button = document.body.appendChild(document.createElement("button"));
  await userEvent.click(button);
  button.remove();
}

// On a busy computer the audio clock can start with a step, about 50 ms. A clock that is wrong is so at every try.
const BUSY = {retry: 3};

test("the clock runs evenly before there is sound, and on as it starts", BUSY, async () => {
  const out = new AudioOutput("/not-there/"), before = performance.now() / 1000, start = out.now();
  const strayed = () => Math.abs((out.now() - start) - (performance.now() / 1000 - before));
  const pause = () => new Promise(done => setTimeout(done, 50));
  out.volume(true, true);
  out.note({at: 0, until: 1, midi: 60}, start);
  out.silence();
  await pause();
  expect(strayed()).toBeLessThan(0.01);

  await clickSomewhere();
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

describe("the audio clock rests to save the battery", () => {
  const real = (ms: number) => new Promise(done => realTimeout(done, ms)), realTimeout = setTimeout;
  const long = {at: 0, until: 60, midi: 60};

  /** An output that is ready, its context, and how loud it is now. The timers of the output wait for vi. */
  async function started() {
    const connect = AudioNode.prototype.connect as (this: AudioNode, ...to: unknown[]) => AudioNode, samples = new Float32Array(256);
    let ear!: AnalyserNode;
    const spy = vi.spyOn(AudioNode.prototype, "connect").mockImplementation(function (this: AudioNode, ...to: unknown[]) {
      if (to[0] === this.context.destination) {
        ear = new AnalyserNode(this.context, {fftSize: 256});
        connect.call(this, ear);
      }
      return connect.apply(this, to);
    } as typeof connect as any);
    const out = new AudioOutput("/not-there/");
    await clickSomewhere();
    await out.ready();
    spy.mockRestore();
    vi.useFakeTimers({toFake: ["setTimeout", "clearTimeout"]});
    onTestFinished(() => { out.close(); vi.useRealTimers(); });
    const level = () => { ear.getFloatTimeDomainData(samples); return Math.max(...samples.map(Math.abs)); };
    return {out, context: ear.context as AudioContext, level};
  }

  /** Milliseconds from asking for the sound until a note is heard. */
  async function delay({out, level}: Awaited<ReturnType<typeof started>>) {
    const asked = performance.now();
    await out.ready();
    out.note(long, out.now());
    while (level() < 0.02 && performance.now() - asked < 2000) await real(1);
    return performance.now() - asked;
  }

  test("5 seconds after a pause; the next note comes without a delay, and the clock is right", BUSY, async () => {
    const sound = await started(), {out, context} = sound;
    out.note(long, out.now());
    await real(100);
    out.silence();
    out.idle();
    vi.advanceTimersByTime(4900);
    await real(400);  // the fading out
    expect(context.state).toBe("running");
    const clock = performance.now() / 1000 - out.now();
    // The best of a few tries: a busy computer misses some, but a delay that is built in would show in all of them.
    let best = Infinity;
    for (let tries = 0; tries < 5 && best >= 100; tries++) {
      vi.advanceTimersByTime(tries ? 5000 : 100);
      await expect.poll(() => context.state).toBe("suspended");
      await real(300);
      best = Math.min(best, await delay(sound));
      out.silence();
      out.idle();
    }
    expect(best).toBeLessThan(100);
    expect(Math.abs(performance.now() / 1000 - out.now() - clock)).toBeLessThan(0.04);
  });

  test("not while a note still sounds, but after it", async () => {
    const {out, context} = await started();
    out.note(long, out.now());
    out.idle();
    vi.advanceTimersByTime(20_000);
    await real(100);
    expect(context.state).toBe("running");
    out.silence();
    vi.advanceTimersByTime(5000);
    await expect.poll(() => context.state).toBe("suspended");
  });

  test("not once more was asked for, however long that has gaps", async () => {
    const {out, context} = await started();
    out.idle();
    vi.advanceTimersByTime(4000);
    await out.ready();
    vi.advanceTimersByTime(20_000);
    await real(100);
    expect(context.state).toBe("running");
  });

  test("a note asked for while it is just going to rest is heard", async () => {
    const sound = await started(), {out, context} = sound;
    const suspend = context.suspend.bind(context);
    context.suspend = async () => { await real(50); await suspend(); };  // some browsers take their time
    out.idle();
    vi.advanceTimersByTime(5000);
    expect(await delay(sound)).toBeLessThan(2000);  // else nothing was heard
    await real(200);
    expect(context.state).toBe("running");
    expect(sound.level()).toBeGreaterThan(0.01);
  });

  test("a rest that the browser never confirms holds up the next note only for a moment", async () => {
    const {out, context} = await started();
    context.suspend = () => new Promise(() => {});
    out.idle();
    vi.advanceTimersByTime(5000);
    const ready = out.ready().then(() => "ready");
    await vi.advanceTimersByTimeAsync(500);  // the player waits for a second
    expect(await Promise.race([ready, real(500)])).toBe("ready");
  });

  test("closing while a note waits for the rest tells only who asked for the note", async () => {
    const {out, context} = await started(), unhandled = vi.fn((event: Event) => event.preventDefault());
    window.addEventListener("unhandledrejection", unhandled);
    onTestFinished(() => window.removeEventListener("unhandledrejection", unhandled));
    const suspend = context.suspend.bind(context);
    context.suspend = async () => { await suspend(); await real(50); };
    out.idle();
    vi.advanceTimersByTime(5000);
    await real(20);
    const failed = out.ready().then(() => false, () => true);
    out.close();
    expect(await failed).toBe(true);
    await real(50);
    expect(unhandled).not.toHaveBeenCalled();
  });

  test("once closed it waits for nothing, also with a note left", async () => {
    const {out} = await started();
    out.note(long, out.now());
    out.close();
    out.idle();
    expect(vi.getTimerCount()).toBe(0);
  });
});

describe("a key that the user presses", () => {
  test("sounds until it is let go, also when it was pressed twice", async () => {
    const sounds = await recorded("upright"), press = (mixer: Mixer) => { mixer.press(69); mixer.press(69); };
    const on = await listen(sounds, press), off = await listen(sounds, press, mixer => mixer.release(69));
    expect(loudest(on, 1.5, 2)).toBeGreaterThan(0.002);
    expect(loudest(off, 0.3, 0.5)).toBeGreaterThan(0.002);
    expect(loudest(off, 1.5, 2)).toBeLessThan(0.001);
  });

  test("ends with everything else", async () => {
    const samples = await listen(await recorded("upright"), mixer => mixer.press(69), mixer => { mixer.silence(); mixer.release(69); });
    expect(loudest(samples, 1.5, 2)).toBeLessThan(0.001);
  });
});

test("what hasn't begun can be dropped, while the rest sounds on", async () => {
  const samples = await listen(await recorded("upright"), mixer => { mixer.note(69, 0, 2); mixer.note(81, 1, 1); }, mixer => mixer.drop());
  expect(loudest(samples, 1, 1.5)).toBeGreaterThan(0.002);
  const kept = await listen(await recorded("upright"), mixer => { mixer.note(69, 0, 2); });
  expect(loudest(samples, 1, 1.5)).toBeCloseTo(loudest(kept, 1, 1.5), 5);
});
