import { describe, expect, it } from 'vitest';
import { levelFraction } from './loudness';

describe('levelFraction', () => {
  it('keeps a sustain 30 dB under the attack visible instead of flat', () => {
    expect(levelFraction(1, 1)).toBe(1);
    expect(levelFraction(Math.pow(10, -30 / 20), 1)).toBeCloseTo(0.25, 5);
    expect(levelFraction(Math.pow(10, -60 / 20), 1)).toBe(0);
    expect(levelFraction(0, 1)).toBe(0);
  });
});
