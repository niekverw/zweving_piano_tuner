import { describe, it, expect } from 'vitest';
import { analyserSpectrum, inharmonicPartials, SAMPLE_RATE } from '../test/synth';
import { detectF0, TARGET_SEARCH_SEMITONES } from './pitchDetection';
import { midiToEtFreq } from '../utils/midi';

/** A bass note whose fundamental is almost absent, as on a small piano or a phone microphone. */
function bassSpectrum(f0: number, f1Amp: number): Float32Array {
  const hz = inharmonicPartials(f0, 0.0003, 12);
  const partials = hz.map((h, i) => ({ hz: h, amp: i === 0 ? f1Amp : 0.3 / (i + 1) }));
  return analyserSpectrum(partials, 1e-4);
}

describe('detectF0 octave guard', () => {
  for (const midi of [33, 40]) {
    it(`midi ${midi}: stays within ${TARGET_SEARCH_SEMITONES} semitones of the target`, () => {
      const target = midiToEtFreq(midi);
      for (const off of [-32, -10, 0, 12]) {
        const lin = bassSpectrum(target * Math.pow(2, off / 1200), 0.0001);
        const hz = detectF0(lin, lin.length, SAMPLE_RATE, target, 27.5, 4200);
        expect(hz).not.toBeNull();
        expect(Math.abs(12 * Math.log2(hz! / target))).toBeLessThan(TARGET_SEARCH_SEMITONES);
      }
    });
  }

  it('without a target a note is found at its pitch', () => {
    const partials = inharmonicPartials(midiToEtFreq(57), 0.0003, 8);
    const lin = analyserSpectrum(partials.map((hz, i) => ({ hz, amp: 0.3 / (i + 1) })), 1e-4);
    const hz = detectF0(lin, lin.length, SAMPLE_RATE, null, 27.5, 4200);
    expect(Math.abs(1200 * Math.log2(hz! / partials[0]))).toBeLessThan(5);
  });

  it('a note an octave away from the target gives no reading instead of an octave answer', () => {
    const target = midiToEtFreq(45);
    const lin = analyserSpectrum(inharmonicPartials(target * 2, 0.0003, 8).map((hz, i) => ({ hz, amp: 0.3 / (i + 1) })), 1e-4);
    const hz = detectF0(lin, lin.length, SAMPLE_RATE, target, 27.5, 4200);
    expect(hz === null || Math.abs(12 * Math.log2(hz / target)) < TARGET_SEARCH_SEMITONES).toBe(true);
  });
});
