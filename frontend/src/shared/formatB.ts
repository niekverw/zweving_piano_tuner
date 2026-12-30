import type { AnalysisResult } from '../types';

/** The inharmonicity B in plain figures: three significant digits, never an exponent (0.000304, 0.00123, 0.0113). */
export function formatB(B: number): string {
  if (B === 0) return '0';
  const rounded = Number(B.toPrecision(3));
  return rounded.toFixed(Math.max(0, 2 - Math.floor(Math.log10(Math.abs(rounded)))));
}

/** "high" or "low" confidence of the stored B. The analysis writes it into the B label ("partial_fit_low+joint_nmf"). */
export function bConfidenceOf(result: Pick<AnalysisResult, 'B' | 'algorithm_B'>): 'high' | 'low' | null {
  if (result.B === null) return null;
  const source = (result.algorithm_B ?? '').split('+')[0];
  return source.endsWith('_low') ? 'low' : 'high';
}
