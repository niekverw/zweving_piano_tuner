import { useEffect, useRef, useState } from 'react';

/** Median window (samples) and EMA gain used for the live cents display. */
export const MEDIAN_WINDOW = 7;
export const EMA_ALPHA = 0.15;

/**
 * Median filter, then exponential moving average. Pure state machine; the
 * hook below drives it from React.
 */
export function createCentsSmoother(medianWindow = MEDIAN_WINDOW, alpha = EMA_ALPHA) {
  let buf: number[] = [];
  let smoothed: number | null = null;
  return {
    push(raw: number): number {
      buf.push(raw);
      if (buf.length > medianWindow) buf.shift();
      const sorted = [...buf].sort((a, b) => a - b);
      const median = sorted[Math.floor(sorted.length / 2)];
      smoothed = smoothed === null ? median : smoothed + alpha * (median - smoothed);
      return smoothed;
    },
    reset() {
      buf = [];
      smoothed = null;
    },
  };
}

/**
 * Smooth a stream of raw cents readings. A null reading resets the filter, and
 * so does a change of `resetKey` (note or microphone changed).
 */
export function useSmoothedCents(raw: number | null, resetKey: string): number | null {
  const smootherRef = useRef(createCentsSmoother());
  const [state, setState] = useState<{ key: string; value: number | null }>({ key: resetKey, value: null });
  const keyRef = useRef(resetKey);

  useEffect(() => {
    if (keyRef.current !== resetKey) {
      keyRef.current = resetKey;
      smootherRef.current.reset();
    }
    if (raw === null) {
      smootherRef.current.reset();
      setState({ key: resetKey, value: null });
    } else {
      setState({ key: resetKey, value: smootherRef.current.push(raw) });
    }
  }, [raw, resetKey]);

  // Never show a value that was smoothed for a previous note / mic state.
  return state.key === resetKey ? state.value : null;
}
