import { describe, it, expect, vi } from 'vitest';
import { renderHook, act } from '@testing-library/react';
import { useThrottledValue } from './useThrottledValue';

describe('useThrottledValue', () => {
  it('shows at most one change per interval, and the latest value', () => {
    vi.useFakeTimers();
    const { result, rerender } = renderHook(({ v }) => useThrottledValue<number | null>(v, 250), { initialProps: { v: 1 as number | null } });
    expect(result.current).toBe(1);
    rerender({ v: 2 }); rerender({ v: 3 });
    expect(result.current).toBe(1);
    act(() => { vi.advanceTimersByTime(260); });
    expect(result.current).toBe(3);
    vi.useRealTimers();
  });

  it('shows "no reading" at once', () => {
    const { result, rerender } = renderHook(({ v }) => useThrottledValue<number | null>(v, 250), { initialProps: { v: 1 as number | null } });
    rerender({ v: null });
    expect(result.current).toBeNull();
  });
});
