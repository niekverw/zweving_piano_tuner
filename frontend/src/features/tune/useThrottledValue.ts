import { useEffect, useRef, useState } from 'react';

/**
 * A value for display that changes at most every `intervalMs` (about 4 times a second by default),
 * so live digits can be read. Decisions never use this: they read the unthrottled value.
 * A change to or from null shows at once, so "no reading" is never delayed.
 */
export function useThrottledValue<T>(value: T, intervalMs = 250, resetKey = ''): T {
  const [shown, setShown] = useState(value);
  // A change of `resetKey` shows the value of that moment at once, so the digits cannot belong to an earlier state.
  const [key, setKey] = useState(resetKey);
  if (key !== resetKey) {
    setKey(resetKey);
    setShown(value);
  }
  const last = useRef(0);
  const latest = useRef(value);
  latest.current = value;

  useEffect(() => {
    const now = performance.now();
    const wait = last.current + intervalMs - now;
    const jump = (value === null) !== (shown === null);
    if (jump || wait <= 0) {
      last.current = now;
      setShown(value);
      return;
    }
    const id = setTimeout(() => { last.current = performance.now(); setShown(latest.current); }, wait);
    return () => clearTimeout(id);
  }, [value, intervalMs, shown]);

  return shown;
}
