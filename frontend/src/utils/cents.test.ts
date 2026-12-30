import { describe, it, expect } from 'vitest';
import { centsBetween, centsToHz, signedCents } from './cents';

describe('cents and Hz', () => {
  it('are 1200 to the octave', () => {
    expect(centsToHz(100, 1200)).toBeCloseTo(200, 9);
    expect(centsBetween(220, 440)).toBeCloseTo(-1200, 9);
  });
});

describe('signedCents', () => {
  it('signs and fixes decimals', () => {
    expect(signedCents(1.84)).toBe('+1.8');
    expect(signedCents(-0.44)).toBe('−0.4');
    expect(signedCents(12, 0)).toBe('+12');
  });
  it('shows a value that rounds to zero as 0.0 with no sign', () => {
    expect(signedCents(-0.03)).toBe('0.0');
    expect(signedCents(0.04)).toBe('0.0');
    expect(signedCents(-0)).toBe('0.0');
    expect(signedCents(0, 0)).toBe('0');
    expect(signedCents(-0.4, 0)).toBe('0');
  });
  it('keeps the sign when the rounded value is not zero', () => {
    expect(signedCents(-0.05)).toBe('−0.1');
    expect(signedCents(0.05)).toBe('+0.1');
  });
});
