/** Made-up sounds for the pictures in the guide: fixed numbers, drawn by the same components as the live ones. */
import type { SpectrumSource } from '../../../audio/spectrumSource';
import { centsToHz } from '../../../utils/cents';
import { midiToEtFreq } from '../../../utils/midi';
import { computeBeatRates, partialHz } from '../beatRates';
import type { BeatTable } from '../BeatRates';
import { LOUDNESS_SECONDS, type LoudnessSample } from '../useLoudness';

/** The note of the examples. */
export const EXAMPLE_MIDI = 69;
export const EXAMPLE_HZ = midiToEtFreq(EXAMPLE_MIDI);
const B = 4e-4;
const PARTIALS = [1, 2, 3, 4, 5, 6, 7, 8];
/** Where its partials belong. */
export const EXAMPLE_PARTIALS = PARTIALS.map((n) => partialHz(EXAMPLE_HZ, B, n));

const BINS = 16384;
const SAMPLE_RATE = 44100;

/** The spectrum of the example string, `cents` away from its target. */
export function spectrumAt(cents: number): SpectrumSource {
  const binHz = SAMPLE_RATE / 2 / BINS;
  // A low, slightly uneven floor, with a peak a few bins wide per partial.
  const db = Float32Array.from({ length: BINS }, (_, i) => -96 + 3 * Math.sin(i * 12.9898));
  PARTIALS.forEach((n) => {
    const at = partialHz(centsToHz(EXAMPLE_HZ, cents), B, n) / binHz;
    for (let i = Math.floor(at) - 8; i <= at + 8; i++) db[i] = Math.max(db[i], -18 - 4 * (n - 1) - 3 * (i - at) ** 2);
  });
  return { frequencyBinCount: BINS, context: { sampleRate: SAMPLE_RATE }, getFloatFrequencyData: (into) => into.set(db.subarray(0, into.length)) };
}

/**
 * The loudness of a struck note that dies away, swelling and fading `beatsPerSecond` times. Without beats it falls
 * fast at first and then slowly, as a good unison may.
 */
export function loudnessOf(beatsPerSecond: number): LoudnessSample[] {
  const struckAt = 1;
  return Array.from({ length: LOUDNESS_SECONDS * 50 + 1 }, (_, i) => {
    const s = i / 50 - struckAt;
    const level = beatsPerSecond === 0
      ? 0.8 * Math.exp(-s) + 0.2 * Math.exp(-s / 7)
      : Math.exp(-s / 2.8) * Math.sqrt((1 + 0.92 * Math.cos(2 * Math.PI * beatsPerSecond * s)) / 1.92);
    return { t: i * 20, rms: s < 0 ? 0 : 0.2 * level };
  });
}

/** The rates of the example note, with these live rates heard; null where the rate is outside what is measured live. */
export function beatTableWith(liveOf: (theoryHz: number) => number): BeatTable {
  const rows = computeBeatRates({ midi: EXAMPLE_MIDI, f0: EXAMPLE_HZ, B });
  return { rows, why: null, live: rows.map((r) => (r.beatRateHz === null ? null : liveOf(r.beatRateHz))) };
}
