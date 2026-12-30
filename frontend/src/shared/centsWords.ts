import type { AnalysisResult } from '../types';
import { signedCents } from '../utils/cents';

/** A margin smaller than this is not worth showing. */
const MARGIN_SHOWN_CENTS = 1;

/**
 * A measured pitch in cents and its margin: "± n" from 1 cent, "± unknown" when the analysis could not tell the margin.
 * A result from before margins were kept (`f0_estimated` null) says nothing about it.
 */
export function centsWords(r: Pick<AnalysisResult, 'cents_deviation' | 'f0_margin_cents' | 'f0_estimated'>): { value: string; margin: string | null } | null {
  if (r.cents_deviation === null) return null;
  const margin = r.f0_margin_cents ?? null;
  const known = r.f0_estimated !== null && r.f0_estimated !== undefined;
  return {
    value: signedCents(r.cents_deviation),
    margin: margin !== null ? (margin >= MARGIN_SHOWN_CENTS ? `± ${margin.toFixed(0)}` : null) : known ? '± unknown' : null,
  };
}
