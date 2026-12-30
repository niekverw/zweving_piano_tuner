import { describe, it, expect } from 'vitest';
import { measurePartials, targetPartialsHz, partialSearchCentreHz } from './partialCents';
import { analyserSpectrum, pianoTone, inharmonicPartials, SAMPLE_RATE } from '../../test/synth';
import { midiToEtFreq } from '../../utils/midi';

const shift = (hz: number, c: number) => hz * Math.pow(2, c / 1200);

/** The offsets (cents from target) of the partials the peak search accepts. */
function accepted(...args: Parameters<typeof measurePartials>): number[] {
  return measurePartials(...args).flatMap((r) => (r.cents === null ? [] : [r.cents]));
}

/** Every partial that was accepted (at least two) is within `tol` cents of `truth`. */
function expectAllNear(cents: number[], truth: number, tol: number) {
  expect(cents.length).toBeGreaterThanOrEqual(2);
  for (const c of cents) expect(Math.abs(c - truth)).toBeLessThan(tol);
}

/** Stored partials as the backend builds them: n * f0 * sqrt(1 + B n^2) at the recorded pitch. */
function stored(midi: number, B: number, recordedCents: number, count = 20): number[] {
  return inharmonicPartials(shift(midiToEtFreq(midi), recordedCents), B, count);
}

/** Live tone whose FIRST PARTIAL is `liveCents` from the target (the frame the f0 meter uses). */
function liveTone(target: number, B: number, liveCents: number) {
  return pianoTone(shift(target, liveCents) / Math.sqrt(1 + B), B);
}

// The live spectrum does not depend on the recorded pitch: one FFT for all the recordings it is measured against.
const spectra = new Map<string, Float32Array>();
function liveSpectrum(target: number, B: number, liveCents: number, noise: number): Float32Array {
  const key = [target, B, liveCents, noise].join();
  let lin = spectra.get(key);
  if (!lin) spectra.set(key, (lin = analyserSpectrum(liveTone(target, B, liveCents), noise)));
  return lin;
}

function measure(midi: number, B: number, recordedCents: number, liveCents: number, noise = 0) {
  const target = midiToEtFreq(midi);
  const lin = liveSpectrum(target, B, liveCents, noise);
  return accepted(lin, lin.length, SAMPLE_RATE, stored(midi, B, recordedCents), target);
}

describe('targetPartialsHz', () => {
  it('puts partial 1 at the target and keeps the stored stretch ratios', () => {
    const p = stored(60, 0.0005, 7);
    const t = targetPartialsHz(p, 261.63)!;
    expect(t[0]).toBeCloseTo(261.63, 6);
    expect(t[4] / t[0]).toBeCloseTo(p[4] / p[0], 9);
  });

  it('is independent of the recorded pitch', () => {
    const a = targetPartialsHz(stored(60, 0.0005, -40), 261.63)!;
    const b = targetPartialsHz(stored(60, 0.0005, +55), 261.63)!;
    a.forEach((v, i) => expect(v).toBeCloseTo(b[i], 6));
  });

  it('returns null for unusable input and NaN for bad entries', () => {
    expect(targetPartialsHz([], 261)).toBeNull();
    expect(targetPartialsHz([0, 500], 261)).toBeNull();
    expect(targetPartialsHz([260, 520], 0)).toBeNull();
    const t = targetPartialsHz([260, -1, 780], 260)!;
    expect(Number.isNaN(t[1])).toBe(true);
    expect(t[2]).toBeCloseTo(780, 6);
  });
});

describe('measurePartials (error from the target, in synthetic spectra with known offsets)', () => {
  it.each([
    [36, 0.0002], [60, 0.0004], [84, 0.002],
  ])('midi %i: reads the live offset whatever the recorded pitch was', (midi, B) => {
    for (const recorded of [-4.5, 12]) {
      for (const live of [-20, 0, 18]) {
        expectAllNear(measure(midi, B, recorded, live), live, 0.7);
      }
    }
  });

  it('regression: a note recorded 4 cents off ET, now exactly on target, reads ~0, not -4', () => {
    const target = midiToEtFreq(60);
    const B = 0.0004;
    const lin = analyserSpectrum(liveTone(target, B, 0), 0);
    expectAllNear(accepted(lin, lin.length, SAMPLE_RATE, stored(60, B, 4), target), 0, 0.5);
    // The old code shifted the stored (recorded-pitch) partials by the target offset only, i.e.
    // it compared against the recorded pitch. Same thing here: partial 1 of the recording as target.
    const recordedPartial1 = stored(60, B, 4)[0];
    const old = accepted(lin, lin.length, SAMPLE_RATE, stored(60, B, 4), recordedPartial1);
    expectAllNear(old, -4, 0.5);
  });

  it('frame: a first-partial reading and a model-f0 reading differ by 600*log2(1+B) cents', () => {
    // This is the f0-vs-first-partial offset (1.7 cents at B = 0.002). The meters use the first-partial frame.
    const B = 0.002;
    const target = midiToEtFreq(84);
    const lin = analyserSpectrum(pianoTone(target, B), 0); // model f0 exactly on target
    const [first] = accepted(lin, lin.length, SAMPLE_RATE, stored(84, B, 0), target);
    expect(first).toBeCloseTo(600 * Math.log2(1 + B), 1);
  });

  it('works with a noise floor', () => {
    expectAllNear(measure(60, 0.0004, 4, -9, 3e-4), -9, 0.7);
  });

  it('is robust to unordered partial lists (no early break)', () => {
    const target = midiToEtFreq(60);
    const lin = analyserSpectrum(liveTone(target, 0.0004, 5), 0);
    const p = stored(60, 0.0004, 0);
    const shuffled = [p[0], ...p.slice(1).reverse()];
    const a = accepted(lin, lin.length, SAMPLE_RATE, p, target).sort((x, y) => x - y);
    const b = accepted(lin, lin.length, SAMPLE_RATE, shuffled, target).sort((x, y) => x - y);
    expect(b).toEqual(a);
  });

  it('skips a partial above Nyquist but still uses the ones after it in the list', () => {
    const target = midiToEtFreq(60);
    const lin = analyserSpectrum(liveTone(target, 0.0004, 5), 0);
    const p = stored(60, 0.0004, 0);
    // Insert an above-Nyquist entry in the middle; with `break` everything after it was lost.
    const withBad = [p[0], p[1], p[2], p[0] * 200, p[3], p[4], p[5]];
    const r = accepted(lin, lin.length, SAMPLE_RATE, withBad, target);
    expect(r).toHaveLength(6);
    expectAllNear(r, 5, 0.7);
  });

  it('accepts only what is there: nothing in silence or without stored partials, one peak for a single partial', () => {
    const target = midiToEtFreq(60);
    expect(accepted(new Float32Array(16384), 16384, SAMPLE_RATE, stored(60, 0.0004, 0), target)).toEqual([]);
    const one = analyserSpectrum([{ hz: target, amp: 0.3 }], 0);
    expect(accepted(one, one.length, SAMPLE_RATE, stored(60, 0.0004, 0), target)).toHaveLength(1);
    expect(accepted(one, one.length, SAMPLE_RATE, [], target)).toEqual([]);
  });

  it('ignores a partial that is far off (outlier limit)', () => {
    // Live note 50 cents sharp: every partial is beyond the 30 cent limit.
    expect(measure(60, 0.0004, 0, 50)).toEqual([]);
  });
});

describe('notes far from the target (a string that needs a large pitch raise)', () => {
  const B = 0.0003;
  const midi = 33;
  const target = midiToEtFreq(midi);
  const f0For = (c: number) => shift(target, c);

  it.each([-52, -45, 40, 70])('reads %i cents when the search is centred on raw f0', (c) => {
    const lin = analyserSpectrum(liveTone(target, B, c), 1e-4);
    const st = stored(midi, B, 0);
    expect(accepted(lin, lin.length, SAMPLE_RATE, st, target)).toEqual([]);
    const centre = partialSearchCentreHz(target, f0For(c));
    expectAllNear(accepted(lin, lin.length, SAMPLE_RATE, st, target, centre), c, 0.5);
  });

  it('keeps the target as the centre within 10 cents, and when f0 is missing or not this note', () => {
    expect(partialSearchCentreHz(target, f0For(8))).toBe(target);
    expect(partialSearchCentreHz(target, null)).toBe(target);
    expect(partialSearchCentreHz(target, f0For(150))).toBe(target);
    expect(partialSearchCentreHz(target, f0For(-52))).toBe(f0For(-52));
    expect(partialSearchCentreHz(target, f0For(-19))).toBe(f0For(-19));
  });

  it('gives the same answer as before for notes near the target', () => {
    const lin = analyserSpectrum(liveTone(target, B, -10), 1e-4);
    const st = stored(midi, B, 0);
    const a = accepted(lin, lin.length, SAMPLE_RATE, st, target);
    const b = accepted(lin, lin.length, SAMPLE_RATE, st, target, partialSearchCentreHz(target, f0For(-10)));
    expect(a.length).toBeGreaterThanOrEqual(2);
    expect(b).toEqual(a);
  });
});
