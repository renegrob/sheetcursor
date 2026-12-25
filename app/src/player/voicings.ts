// How each sound is made from its recordings. The loudness is set so that all sounds are equally loud.
import type {SoundId} from "../instruments/instruments.ts";
import {english} from "../text/english.ts";

/**
 * `folder`: in sounds/; the service worker keeps what is in a folder there only once it was used. `size`: in MB, of what not everybody has.
 * `least`: seconds that a note sounds at least. `fade`: how fast it ends. `amplified`: the loudness after the amplifier, if it goes through that.
 */
export interface Voicing { folder: string; size?: number; loudness: number; least: number; fade: number; amplified?: number; failed?: string }

const failed = english("The guitar sound couldn't be loaded, so you hear simple tones.");

export const VOICINGS: Record<SoundId, Voicing> = {
  upright: {folder: "", loudness: 0.25, least: 0.25, fade: 0.12},
  clean: {folder: "guitar/clean/", size: 1.2, loudness: 0.62, least: 0.1, fade: 0.03, failed},
  crunch: {folder: "guitar/crunch/", size: 1.8, loudness: 0.35, least: 0.1, fade: 0.03, amplified: 0.125, failed},
};
