import { describe, expect, it } from 'vitest';
import { formatB } from './formatB';

describe('formatB', () => {
  it('writes three significant digits without an exponent', () => {
    expect([3.04e-4, 1.234e-3, 0.01128, 5.5e-5, 9.999e-4, -1.2e-4].map(formatB)).toEqual(['0.000304', '0.00123', '0.0113', '0.0000550', '0.00100', '-0.000120']);
  });
});
