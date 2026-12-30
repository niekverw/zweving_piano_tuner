/**
 * Computes how fast a note beats against the notes an interval above it, when both are at their targets.
 *
 * Beat rate = |n * f_lower - m * f_upper| where n:m is the just interval ratio.
 * For an inharmonic string partial k has frequency:
 *   f_k = k * f0 * sqrt(1 + B * k^2)
 *
 * The recorded pitch and partials of a note play no part: they say where the string was, not where it is going.
 */

export interface BeatRateRow {
  interval: string;
  ratio: string;           // e.g. "2:1"
  upperNoteMidi: number;
  upperNoteName: string;
  beatRateHz: number | null;
}

import { midiToEtFreq, midiToNoteName } from '../../utils/midi';
import { centsToHz } from '../../utils/cents';

/**
 * Returns the frequency of partial `k` (1-indexed) for a note with fundamental f0
 * and inharmonicity coefficient B.
 */
export function partialHz(f0: number, B: number, k: number): number {
  return k * f0 * Math.sqrt(1 + B * k * k);
}

/**
 * The standard tuning intervals above a note, with the pair of partials that nearly coincide:
 * partial `lowerK` of the lower note against partial `upperK` of the upper note. The one definition, used by
 * the theoretical beat rates and by the live measurement.
 */
export const INTERVALS = [
  { name: 'Octave',      semitones: 12, lowerK: 2, upperK: 1, ratio: '2:1' },
  { name: 'Fifth',       semitones:  7, lowerK: 3, upperK: 2, ratio: '3:2' },
  { name: 'Fourth',      semitones:  5, lowerK: 4, upperK: 3, ratio: '4:3' },
  { name: 'Major Third', semitones:  4, lowerK: 5, upperK: 4, ratio: '5:4' },
  { name: 'Minor Third', semitones:  3, lowerK: 6, upperK: 5, ratio: '6:5' },
] as const;

/** The target of the lower note, and those of the upper notes. */
export interface IntervalSource {
  /** MIDI note number of the lower note. */
  midi: number;
  /** Model fundamental (Hz) of the lower note at its target. */
  f0: number;
  /** Inharmonicity coefficient of the lower note. */
  B: number;
  /** The pitch of the piano (A4, Hz), which the targets of the upper notes count from. Default 440. */
  a4?: number;
  /** B keyed by midi; an upper note without one takes the lower note's B. */
  upperBMap?: Record<number, number>;
  /** Target offset from equal temperament, in cents, of an upper note; null when it has no target. Default 0 = ET. */
  upperTargetCents?: (upperMidi: number) => number | null;
}

/**
 * The coinciding partials of every interval at the targets, in Hz, in the order of INTERVALS. An upper note without a
 * target is listened for at ET; it gets no beat rate.
 */
export function coincidentPairs({ midi, f0, B, a4, upperBMap, upperTargetCents }: IntervalSource) {
  return INTERVALS.map(({ semitones, lowerK, upperK }) => {
    const upperMidi = midi + semitones;
    const f0Upper = centsToHz(midiToEtFreq(upperMidi, a4), upperTargetCents?.(upperMidi) ?? 0);
    return { lowerHz: partialHz(f0, B, lowerK), upperHz: partialHz(f0Upper, upperBMap?.[upperMidi] ?? B, upperK) };
  });
}

/** Theoretical beat rates of the standard tuning intervals above a note. */
export function computeBeatRates(source: IntervalSource): BeatRateRow[] {
  const pairs = coincidentPairs(source);
  return INTERVALS.map(({ name, semitones, ratio }, i) => {
    const upperMidi = source.midi + semitones;
    return {
      interval: name,
      ratio,
      upperNoteMidi: upperMidi,
      upperNoteName: midiToNoteName(upperMidi),
      beatRateHz: source.upperTargetCents?.(upperMidi) === null ? null : Math.abs(pairs[i].lowerHz - pairs[i].upperHz),
    };
  });
}
