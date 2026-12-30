import { useEffect, useRef, useState } from 'react';
import { holdVerdict, type HeldView, type VerdictHold } from './verdictHold';
import type { TuneView } from './tuneView';

const TICK_MS = 100;

/**
 * The view to draw (verdictHold.ts). A held verdict appears only when asked again, so a timer asks while one is
 * pending. A change of `resetKey` (note or string) forgets what was on screen.
 */
export function useHeldVerdict(view: TuneView, resetKey: string): HeldView {
  const memory = useRef<{ key: string; hold: VerdictHold | null }>({ key: resetKey, hold: null });
  const [, setTick] = useState(0);
  if (memory.current.key !== resetKey) memory.current = { key: resetKey, hold: null };
  const hold = holdVerdict(memory.current.hold, view, performance.now());
  memory.current.hold = hold;

  const { pending } = hold.view;
  useEffect(() => {
    if (!pending) return;
    const id = setInterval(() => setTick((t) => t + 1), TICK_MS);
    return () => clearInterval(id);
  }, [pending]);

  return hold.view;
}
