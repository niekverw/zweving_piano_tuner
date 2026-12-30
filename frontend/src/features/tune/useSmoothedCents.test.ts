import { describe, it, expect } from 'vitest';
import { renderHook } from '@testing-library/react';
import { createCentsSmoother, useSmoothedCents } from './useSmoothedCents';

describe('createCentsSmoother', () => {
  it('starts at the first reading', () => {
    expect(createCentsSmoother().push(4)).toBe(4);
  });

  it('applies the EMA to the median', () => {
    const s = createCentsSmoother();
    s.push(0);
    // buffer [0, 10] -> sorted[1] = 10 -> 0 + 0.15 * (10 - 0)
    expect(s.push(10)).toBeCloseTo(1.5);
  });

  it('rejects a single outlier through the median', () => {
    const s = createCentsSmoother();
    for (let i = 0; i < 6; i++) s.push(1);
    const afterOutlier = s.push(40);
    expect(afterOutlier).toBeCloseTo(1, 5);
  });

  it('forgets everything on reset', () => {
    const s = createCentsSmoother();
    s.push(30);
    s.push(30);
    s.reset();
    expect(s.push(-5)).toBe(-5);
  });
});

describe('useSmoothedCents', () => {
  it('returns null until there is a reading, then smooths', () => {
    const { result, rerender } = renderHook(({ raw }) => useSmoothedCents(raw, 'a'), { initialProps: { raw: null as number | null } });
    expect(result.current).toBeNull();
    rerender({ raw: 10 });
    expect(result.current).toBe(10);
    rerender({ raw: 20 });
    // buffer [10, 20] -> median sorted[1] = 20 -> 10 + 0.15 * 10
    expect(result.current).toBeCloseTo(11.5);
  });

  it('goes back to null when the reading disappears and starts fresh afterwards', () => {
    const { result, rerender } = renderHook(({ raw }) => useSmoothedCents(raw, 'a'), { initialProps: { raw: 10 as number | null } });
    expect(result.current).toBe(10);
    rerender({ raw: null });
    expect(result.current).toBeNull();
    rerender({ raw: -4 });
    expect(result.current).toBe(-4);
  });

  it('does not carry a smoothed value over to another note', () => {
    const { result, rerender } = renderHook(({ raw, key }) => useSmoothedCents(raw, key), { initialProps: { raw: 30 as number | null, key: 'n60' } });
    expect(result.current).toBe(30);
    rerender({ raw: -2, key: 'n61' });
    expect(result.current).toBe(-2);
  });
});
