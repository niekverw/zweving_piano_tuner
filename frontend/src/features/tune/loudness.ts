/** The loudness display covers this many dB below the loudest moment. */
export const LEVEL_RANGE_DB = 40;

/** Display height of a level: 0 at LEVEL_RANGE_DB below the maximum, 1 at the maximum. */
export function levelFraction(v: number, max: number): number {
  if (v <= 0 || max <= 0) return 0;
  return Math.min(1, Math.max(0, 1 + (20 * Math.log10(v / max)) / LEVEL_RANGE_DB));
}
