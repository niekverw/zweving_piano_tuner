/** The loudness of a take, kept while it comes in: what the take curve draws. Real samples only. */
import type { Target } from './recordingMachine';

/** Samples per point of the curve: about 23 ms. */
const BLOCK = 1024;
/** Loudness at the bottom of the curve, in dB relative to full scale. */
const FLOOR_DB = -60;

export interface TakeCurve extends Target {
  /** One point per block: when it ends, in seconds from the start of the take, and its level from 0 to 1. */
  points: { at: number; level: number }[];
}

export function newCurve({ sessionId, midi }: Target): TakeCurve {
  return { sessionId, midi, points: [] };
}

/** Where a block's RMS stands between the floor and full scale. */
export function loudness(samples: Float32Array): number {
  let sum = 0;
  for (const s of samples) sum += s * s;
  const db = 10 * Math.log10(sum / samples.length);
  return Math.min(1, Math.max(0, 1 - db / FLOOR_DB));
}

export function addSound(curve: TakeCurve, samples: Float32Array, sampleRate: number): TakeCurve {
  const points = [...curve.points];
  let at = points.length ? points[points.length - 1].at : 0;
  for (let i = 0; i < samples.length; i += BLOCK) {
    const block = samples.subarray(i, i + BLOCK);
    at += block.length / sampleRate;
    points.push({ at, level: loudness(block) });
  }
  return { ...curve, points };
}
