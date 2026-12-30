import { useEffect, useRef, useState } from 'react';
import { computeGuidance, initialGuidanceMemory, type Guidance, type GuidanceInput } from './guidance';

/** Re-evaluate at least this often, so a dead detector or a stalled stream cannot leave an old instruction up. */
const TICK_MS = 100;

/**
 * Runs the pure guidance state machine for the Tuning screen. `input` is null when there is no
 * selected note. The memory (stability run, hysteresis) lives in a ref; the timer only forces
 * re-evaluation while the microphone is on.
 */
export function useGuidance(input: Omit<GuidanceInput, 'nowMs'> | null, resetKey = ''): Guidance | null {
  const memRef = useRef(initialGuidanceMemory());
  // Another note or string: nothing that was heard for the last one counts for it.
  const keyRef = useRef(resetKey);
  if (keyRef.current !== resetKey) {
    keyRef.current = resetKey;
    memRef.current = initialGuidanceMemory();
  }
  const [, setTick] = useState(0);
  const micOn = input?.micOn ?? false;

  useEffect(() => {
    if (!micOn) return;
    const id = setInterval(() => setTick((t) => t + 1), TICK_MS);
    return () => clearInterval(id);
  }, [micOn]);

  if (!input) return null;
  return computeGuidance(memRef.current, { ...input, nowMs: performance.now() });
}
