import { describe, it, expect } from 'vitest';
import { createNsdfScratch, detectBeatRate, liveBeatCell } from './beatNsdf';
import { narrowbandAmplitude, HIST_LEN } from './usePartialEnvelopes';

const SR = 44100;
const FFT = 32768;
const FPS = 60;
/** Bins each side of the partial that are computed; narrowbandAmplitude reads ±5 Hz, 4 of them. */
const BINS = 5;

const COS = new Float64Array(FFT);
const SIN = new Float64Array(FFT);
for (let i = 0; i < FFT; i++) { COS[i] = Math.cos((2 * Math.PI * i) / FFT); SIN[i] = Math.sin((2 * Math.PI * i) / FFT); }

/** The spectrum's magnitude in bin k alone (a direct DFT): the detector reads a handful of the 16384 bins. */
function binMagnitude(seg: Float64Array, k: number): number {
  let re = 0;
  let im = 0;
  for (let i = 0, p = 0; i < FFT; i++, p = (p + k) & (FFT - 1)) { re += seg[i] * COS[p]; im -= seg[i] * SIN[p]; }
  return Math.hypot(re, im);
}

/**
 * What the live meter sees: two partials `beatHz` apart, a decaying note, the 32768-point spectrum of the
 * analyser at 60 frames a second, the narrow band around the lower partial, and the beat detector on that.
 */
function measure(beatHz: number, seconds = 12): number | null {
  const f = 880;
  const n = Math.ceil(seconds * SR);
  const x = new Float64Array(n);
  for (let i = 0; i < n; i++) {
    const t = i / SR;
    x[i] = Math.exp(-t / 5) * (Math.sin(2 * Math.PI * f * t) + Math.sin(2 * Math.PI * (f + beatHz) * t));
  }
  const win = new Float64Array(FFT);
  for (let i = 0; i < FFT; i++) { const a = (2 * Math.PI * i) / FFT; win[i] = 0.42 - 0.5 * Math.cos(a) + 0.08 * Math.cos(2 * a); }
  const env = new Float32Array(HIST_LEN);
  // NaN outside the bins computed here: reading one of those would show up as a failure, not as silence.
  const buf = new Float32Array(FFT / 2).fill(NaN);
  const centre = Math.round((f * FFT) / SR);
  let frames = 0;
  const seg = new Float64Array(FFT);
  for (let t = FFT; t <= n && frames < HIST_LEN; t += Math.round(SR / FPS)) {
    for (let i = 0; i < FFT; i++) seg[i] = x[t - FFT + i] * win[i];
    for (let k = centre - BINS; k <= centre + BINS; k++) buf[k] = 20 * Math.log10(binMagnitude(seg, k) / FFT + 1e-12);
    env[frames++] = narrowbandAmplitude(buf, SR, f);
  }
  return detectBeatRate(env, frames, HIST_LEN, FPS, createNsdfScratch(HIST_LEN));
}

describe('live beat rate from synthetic beating partials', () => {
  it('measures a slow beat (0.5 per second) within 0.1', () => {
    const r = measure(0.5);
    expect(r).not.toBeNull();
    expect(Math.abs((r as number) - 0.5)).toBeLessThan(0.1);
  });
  it('gives no number for beats the window cannot resolve (2 and 8 per second), never a made-up one', () => {
    expect(measure(2)).toBeNull();
    expect(measure(8)).toBeNull();
  });
  it('gives no number for a steady tone', () => {
    expect(measure(0)).toBeNull();
  });
});

describe('liveBeatCell', () => {
  it('shows a measured rate, "<x" for a theory rate below the range, and nothing otherwise', () => {
    expect(liveBeatCell(0.5, 0.5, true)).toEqual({ kind: 'rate', hz: 0.5 });
    expect(liveBeatCell(null, 0.1, true)).toEqual({ kind: 'below' });
    expect(liveBeatCell(null, 0.78, true)).toEqual({ kind: 'none' });
    // above the range the live meter cannot resolve: an empty cell, even if some artefact was measured
    expect(liveBeatCell(null, 12, true)).toEqual({ kind: 'outOfRange' });
    expect(liveBeatCell(3.1, 8.78, true)).toEqual({ kind: 'outOfRange' });
    expect(liveBeatCell(null, null, true)).toEqual({ kind: 'none' });
  });

  it('claims nothing without a tone, except that a rate is too fast to measure', () => {
    expect(liveBeatCell(null, 0.1, false)).toEqual({ kind: 'none' });
    expect(liveBeatCell(0.5, 0.5, false)).toEqual({ kind: 'none' });
    expect(liveBeatCell(null, 12, false)).toEqual({ kind: 'outOfRange' });
  });
});
