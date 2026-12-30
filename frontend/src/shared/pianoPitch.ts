/**
 * The pitch a piano is tuned to. On screen, cents count from equal temperament at that pitch; what is stored (recorded
 * pitches, curves, the target of a mark) stays against A4 = 440, so nothing is calculated again when the pitch changes.
 */
import { useSessionStore } from '../stores/session';
import type { AnalysisResult } from '../types';

export const STANDARD_A4 = 440;
/** As the server has them. */
export const A4_RANGE = { min: 425, max: 445 };

/** Cents from equal temperament at 440 to equal temperament at `a4`. */
export const pitchShift = (a4: number): number => 1200 * Math.log2(a4 / STANDARD_A4);

/** A stored result with its cents counted from the piano's own pitch. */
export const atPitch = <T extends Pick<AnalysisResult, 'cents_deviation'>>(result: T, a4: number): T =>
  (result.cents_deviation === null ? result : { ...result, cents_deviation: result.cents_deviation - pitchShift(a4) });

/** "A4 = 435 Hz", said wherever the pitch is not 440; null at 440. */
export const pitchWords = (a4: number): string | null => (a4 === STANDARD_A4 ? null : `A4 = ${a4} Hz`);

/** The pitch of the open piano. */
export const usePianoA4 = (): number => useSessionStore((s) => s.currentSession?.a4_hz ?? STANDARD_A4);
