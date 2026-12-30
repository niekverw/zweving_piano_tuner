import type { AnalysisResult, TuningRun } from '../../types';

/**
 * The B of this piano at a key, for the live meter (engine PIT-13): what the newest Zweving curve's model says
 * there (`model_B` of its note accounts), else the B measured on the recording of the key. Null when neither exists, and
 * the meter then uses the general prior. Never an assumed B: an analysis holds that in another field.
 *
 * `analysis` is null for a doubtful recording.
 */
export function keyB(midi: number, runs: readonly TuningRun[], analysis: AnalysisResult | null): number | null {
  let newest: TuningRun | null = null;
  for (const run of runs) {
    if (run.status === 'done' && run.notes[midi]?.model_B != null && (newest === null || run.created_at > newest.created_at)) newest = run;
  }
  return newest?.notes[midi].model_B ?? analysis?.B ?? null;
}
