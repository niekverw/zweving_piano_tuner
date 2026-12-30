import { describe, it, expect } from 'vitest';
import { measurePartials, targetPartialsHz } from './partialCents';
import {
  ZOOM_DB_RANGE, ZOOM_MAX_PARTIAL, ZOOM_WINDOW_CENTS, centsToX, levelDb, levelFraction, magnitudeAtHz,
  strongestAmp, zoomPartials, zoomProfile,
} from './partialZoom';
import { centsToHz } from '../../utils/cents';
import { freqToX, xToFreq } from './spectrumScale';
import { analyserSpectrum, pianoTone, inharmonicPartials, SAMPLE_RATE, type SynthPartial } from '../../test/synth';

const B = 0.0005;
const target = 261.63;
const stored = inharmonicPartials(target, B, 12);
const spectrum = () => analyserSpectrum(pianoTone(target / Math.sqrt(1 + B), B), 0);

describe('window maths', () => {
  it('maps cents to the panel: -30 at the left edge, 0 in the middle, +30 at the right edge', () => {
    expect(centsToX(-ZOOM_WINDOW_CENTS, 100)).toBe(0);
    expect(centsToX(0, 100)).toBe(50);
    expect(centsToX(ZOOM_WINDOW_CENTS, 100)).toBe(100);
    expect(centsToX(5, 120)).toBeCloseTo(70, 9);
  });

  it('limits panels to partials 1 to 8 below the plotted range', () => {
    expect(zoomPartials([100, 200, 300, 400, 500, 600, 700, 800, 900, 1000]).map((p) => p.n)).toEqual([1, 2, 3, 4, 5, 6, 7, 8]);
    expect(zoomPartials([4000, 8000, 12000, NaN, 20000]).map((p) => p.n)).toEqual([1, 2]);
  });

  it('the spectrum axis maps back and forth', () => {
    expect(xToFreq(freqToX(440, 800), 800)).toBeCloseTo(440, 6);
  });

  it('reads the spectrum between bins and puts the peak of a tone at the centre of its window', () => {
    const lin = spectrum();
    const exp = targetPartialsHz(stored, target)!;
    const prof = zoomProfile(lin, lin.length, SAMPLE_RATE, exp[1], 61);
    const maxAt = prof.indexOf(Math.max(...prof));
    expect(Math.abs(maxAt - 30)).toBeLessThanOrEqual(3);
    expect(magnitudeAtHz(lin, lin.length, SAMPLE_RATE, exp[1])).toBeGreaterThan(0);
  });
});

describe('level relative to the strongest partial', () => {
  it('is 0 dB for the strongest and negative below, and shares one scale', () => {
    expect(levelDb(1, 1)).toBe(0);
    expect(levelDb(0.5, 1)).toBeCloseTo(-6.02, 2);
    expect(levelDb(0, 1)).toBeNull();
    expect(levelFraction(1, 1)).toBe(1);
    expect(levelFraction(Math.pow(10, -ZOOM_DB_RANGE / 20), 1)).toBeCloseTo(0, 9);
    expect(levelFraction(1e-9, 1)).toBe(0);
  });

  it('the strongest amp is taken over the accepted peaks only', () => {
    const lin = spectrum();
    const r = measurePartials(lin, lin.length, SAMPLE_RATE, stored, target);
    const amps = r.filter((x) => x.peak).map((x) => x.peak!.amp);
    expect(strongestAmp(r)).toBe(Math.max(...amps));
    expect(strongestAmp([])).toBe(0);
  });
});

describe('strip offsets track a known deviation (regression)', () => {
  /** Stored partial list of note G#3 as the backend gave it for the CP70 recording: B = 0.00039068. */
  const REAL_56 = [207.1975, 414.6301609964095, 622.5328987133511, 831.1395841246856, 1040.6828086791788, 1251.3934208214075, 1463.5001158410944, 1677.2290421623882, 1892.80342675723, 2110.443222065872, 2330.3647764781385, 2552.7805300795926];
  const cases: { name: string; stored: number[]; target: number }[] = [
    { name: "the stored ratios of CP70 note 56 (B = 0.00039)", stored: REAL_56, target: 207.65234878997256 * Math.pow(2, -2.9 / 1200) },
  ];

  /** A live tone whose every partial sits `truthCents` from where it should be for `target` (the ratios are the piano's). */
  const live = (stored: number[], target: number, truthCents: number): SynthPartial[] =>
    targetPartialsHz(stored, target)!.slice(0, 10).map((hz, i) => ({ hz: centsToHz(hz, truthCents), amp: 0.3 / Math.pow(i + 1, 0.9) }));

  for (const c of cases) {
    for (const truth of [-12, 0, 15]) {
      it(`${c.name}: a note ${truth} cents off reads ${truth} on partials 1 to 8`, () => {
        const lin = analyserSpectrum(live(c.stored, c.target, truth), 0);
        const readings = measurePartials(lin, lin.length, SAMPLE_RATE, c.stored, c.target);
        for (let n = 1; n <= ZOOM_MAX_PARTIAL; n++) {
          expect(readings[n - 1].cents, `partial ${n}`).not.toBeNull();
          expect(Math.abs(readings[n - 1].cents! - truth), `partial ${n}`).toBeLessThan(0.2);
        }
      });
    }
  }
});
