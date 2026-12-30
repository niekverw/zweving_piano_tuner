import { describe, it, expect } from 'vitest';
import { computeBeatRates, coincidentPairs, partialHz, INTERVALS, type IntervalSource } from './beatRates';
import beatGolden from '../../../../shared/golden/beat_rates.json';
import partialsGolden from '../../../../shared/golden/partials.json';
import { targetPartialsHz } from './partialCents';

const beats = (
  midi: number, f0: number, B: number,
  upperBMap?: IntervalSource['upperBMap'], upperTargetCents?: IntervalSource['upperTargetCents'],
) => computeBeatRates({ midi, f0, B, upperBMap, upperTargetCents });

describe('coincidentPairs', () => {
  it('gives, per interval, the two partials whose difference is the beat rate', () => {
    const source = { midi: 69, f0: 440, B: 1e-3 };
    const pairs = coincidentPairs(source);
    expect(pairs).toHaveLength(INTERVALS.length);
    computeBeatRates(source).forEach((r, i) => expect(r.beatRateHz).toBeCloseTo(Math.abs(pairs[i].lowerHz - pairs[i].upperHz), 9));
    expect(pairs[0].lowerHz).toBeCloseTo(partialHz(440, 1e-3, 2), 9);
    expect(pairs[0].upperHz).toBeCloseTo(partialHz(880, 1e-3, 1), 9);
  });
});

/**
 * Hand-computed for A4 (440 Hz), equal temperament, B = 1e-3 for both notes.
 * Partial k of a string: f_k = k * f0 * sqrt(1 + B k^2). The beat rate is the difference between the
 * two nearly coinciding partials of the interval, in beats per second.
 *   octave  (2,1): 881.7582 vs 880.4399 (A5 880.000)          -> 1.3184
 *   fifth   (3,2): 1325.9267 vs 1321.1446 (E5 659.2551)       -> 4.7821
 *   fourth  (4,3): 1774.0241 vs 1769.8998 (D5 587.3295)       -> 4.1243
 *   M third (5,4): 2227.3302 vs 2235.1303 (C#5 554.3653)      -> 7.8001
 *   m third (6,5): 2687.0999 vs 2648.7570 (C5 523.2511)       -> 38.3429
 */
describe('computeBeatRates for A4, B = 1e-3', () => {
  const rows = beats(69, 440, 1e-3);
  const expected = [1.3184, 4.7821, 4.1243, 7.8001, 38.3429];

  it('returns the five intervals with their upper notes and ratios', () => {
    expect(rows.map((r) => r.interval)).toEqual(['Octave', 'Fifth', 'Fourth', 'Major Third', 'Minor Third']);
    expect(rows.map((r) => r.ratio)).toEqual(['2:1', '3:2', '4:3', '5:4', '6:5']);
    expect(rows.map((r) => r.upperNoteName)).toEqual(['A5', 'E5', 'D5', 'C#5', 'C5']);
  });
  it('gives the hand-computed beats per second', () => {
    rows.forEach((r, i) => expect(r.beatRateHz).toBeCloseTo(expected[i], 3));
  });
  it('uses the analysed B of the upper note when it is known', () => {
    const upper = beats(69, 440, 1e-3, { 81: 2e-3 });
    // A5 partial 1 with B = 2e-3: 880 * sqrt(1.002) = 880.8792
    expect(upper[0].beatRateHz).toBeCloseTo(881.7582 - 880.8792, 3);
  });
  it('puts the upper note at its tuning target, not at ET, when a reference gives one', () => {
    const at = beats(69, 440, 1e-3, undefined, (m) => (m === 81 ? 10 : 0));
    // A5 target is 10 cents above ET; partial 1 with B = 1e-3: 880 * 2^(10/1200) * sqrt(1.001)
    const upperPartial = 880 * Math.pow(2, 10 / 1200) * Math.sqrt(1.001);
    expect(at[0].beatRateHz).toBeCloseTo(upperPartial - 881.7582, 3);
    // Notes without an offset stay at ET.
    expect(at[1].beatRateHz).toBeCloseTo(4.7821, 3);
  });
  it('counts the upper notes from the pitch of the piano', () => {
    const k = 435 / 440;
    const rows435 = computeBeatRates({ midi: 69, f0: 440 * k, B: 1e-3, a4: 435 });
    rows435.forEach((r, i) => expect(r.beatRateHz).toBeCloseTo(expected[i] * k, 3));
  });
  it('gives no rate against a note without a target', () => {
    const at = beats(69, 440, 1e-3, undefined, (m) => (m === 81 ? null : 0));
    expect(at.map((r) => r.beatRateHz === null)).toEqual([true, false, false, false, false]);
  });
});

// shared/golden/ is written by the backend engine (cd backend && venv/bin/python -m evaluation.golden); the frontend must say the same.

describe('beat rates and partial positions against shared/golden', () => {
  for (const c of beatGolden.cases) {
    it(`beat rates of the five intervals above MIDI ${c.midi} (lower ${c.lower_cents} cents, upper target ${c.upper_target_cents} cents) within 1e-3 Hz`, () => {
      const upperBMap: Record<number, number> = {};
      if (c.B_upper !== null) for (const r of c.rows) upperBMap[r.upper_midi] = c.B_upper;
      const rows = beats(c.midi, c.f0_lower_hz, c.B_lower, upperBMap, () => c.upper_target_cents);
      expect(rows).toHaveLength(c.rows.length);
      rows.forEach((r, i) => {
        expect(r.ratio).toBe(c.rows[i].ratio);
        expect(r.upperNoteMidi).toBe(c.rows[i].upper_midi);
        expect(Math.abs((r.beatRateHz as number) - c.rows[i].beat_hz)).toBeLessThan(1e-3);
      });
    });
  }

  it('the partial pairs are the ones the engine uses', () => {
    expect(beatGolden.partial_pairs).toEqual([[2, 1], [3, 2], [4, 3], [5, 4], [6, 5]]);
  });

  for (const c of partialsGolden.cases) {
    it(`partials 1-${partialsGolden.n_partials} of MIDI ${c.midi} (B ${c.B_model}, target ${c.target_cents} cents): f_n = n f0 sqrt(1 + B n^2)`, () => {
      c.model_partials_hz.forEach((hz, i) => expect(partialHz(c.f0_model_hz, c.B_model, i + 1)).toBeCloseTo(hz, 3));
      c.played_partials_hz.forEach((hz, i) => expect(partialHz(c.f0_played_hz, c.B_played, i + 1)).toBeCloseTo(hz, 3));
    });
    if (c.B_played === c.B_model) {
      it(`placing the played partials on the target (MIDI ${c.midi}, B ${c.B_model}, off ${c.f0_offset_cents} cents) lands them on the model, and their offset is the played one`, () => {
        const placed = targetPartialsHz(c.played_partials_hz, c.model_partials_hz[0])!;
        placed.forEach((hz, i) => expect(Math.abs(1200 * Math.log2(hz / c.model_partials_hz[i]))).toBeLessThan(1e-3));
        c.played_partials_hz.forEach((hz, i) => expect(Math.abs(1200 * Math.log2(hz / placed[i]) - c.cents_vs_model[i])).toBeLessThan(2e-3));
      });
    }
  }
});
