import { describe, it, expect } from 'vitest';
import { analyserSpectrum, pianoTone, SAMPLE_RATE } from '../test/synth';
import { findPeakNear } from './pitchDetection';
import { midiToEtFreq } from '../utils/midi';
import { centsBetween } from '../utils/cents';

/**
 * Accuracy of the detector's normal path (peak search near the target, which is what runs once a
 * note is selected) on synthetic inharmonic tones, 32768-point Blackman spectrum, 44.1 kHz.
 * Measured against the frequency of the first partial, which is what the peak search finds.
 * Typical errors (cents): A0 0.1-0.5, A1 0.1-0.2, middle register under 0.1, treble under 0.05.
 */
const REGISTERS: Array<{ midi: number; B: number; weakFundamental: boolean }> = [
  { midi: 21, B: 0.0003, weakFundamental: true },
  { midi: 33, B: 0.0002, weakFundamental: true },
  { midi: 60, B: 0.0004, weakFundamental: false },
  { midi: 84, B: 0.002, weakFundamental: false },
  { midi: 105, B: 0.012, weakFundamental: false },
];

describe('peak search near the target', () => {
  for (const { midi, B, weakFundamental } of REGISTERS) {
    it(`midi ${midi}: within 1 cent for offsets of -30..+30 cents`, () => {
      const et = midiToEtFreq(midi);
      for (const off of [-30, -7, 0, 7, 30]) {
        const f0 = et * Math.pow(2, off / 1200);
        const tone = pianoTone(f0, B, { weakFundamental });
        const lin = analyserSpectrum(tone, 1e-4);
        const peak = findPeakNear(et, lin, lin.length, SAMPLE_RATE);
        expect(peak, `midi ${midi} off ${off}`).not.toBeNull();
        expect(Math.abs(centsBetween(peak!.freq, tone[0].hz)), `midi ${midi} off ${off}`).toBeLessThan(1);
      }
    });
  }

  it('is unbiased across bin positions at A0 where one bin is 84 cents (log-magnitude interpolation)', () => {
    const et = midiToEtFreq(21);
    let worst = 0;
    for (let off = -40; off <= 40; off += 4) {
      const f = et * Math.pow(2, off / 1200);
      const lin = analyserSpectrum([{ hz: f, amp: 0.3 }], 0);
      const peak = findPeakNear(et, lin, lin.length, SAMPLE_RATE)!;
      worst = Math.max(worst, Math.abs(centsBetween(peak.freq, f)));
    }
    expect(worst).toBeLessThan(0.6);
  });
});
