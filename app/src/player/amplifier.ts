// A guitar amplifier that is turned up until it growls. All notes go through the same one, so that chords growl together.
const DRIVE = 14, BIAS = 0.12;  // how much it distorts, and how unevenly, as a tube does
const BRIGHTEST = 4500;  // the loudspeaker lets nothing harsh through

export function amplifier(context: BaseAudioContext): {input: AudioNode; output: AudioNode} {
  const filter = (type: BiquadFilterType, frequency: number, more: BiquadFilterOptions = {}) =>
    new BiquadFilterNode(context, {type, frequency, Q: 0.7, ...more});
  const curve = Float32Array.from({length: 4097}, (_, i) => Math.tanh((i / 2048 - 1) * 3 + BIAS) - Math.tanh(BIAS));
  const chain = [
    filter("highpass", 110),
    new GainNode(context, {gain: DRIVE}),
    new WaveShaperNode(context, {curve, oversample: "4x"}),
    filter("highpass", 75),
    filter("peaking", 400, {Q: 1, gain: -3}),
    filter("peaking", 2400, {Q: 1, gain: 4}),
    filter("lowpass", BRIGHTEST),
    filter("lowpass", BRIGHTEST * 1.15),
  ];
  chain.reduce((from, to) => { from.connect(to); return to; });
  return {input: chain[0], output: chain.at(-1)!};
}
