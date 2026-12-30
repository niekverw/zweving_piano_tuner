import type { AnalysisResult, KeyStatus, NoteMap, Session, TuningRun } from '../types';
import { progressFromStatuses } from './pianoProgress';
import { getMethod } from '../methods';
import { curveCounts, latestDoneRunsByAlgorithm } from '../methods/runs';
import { pianoSteps, tuningProgress } from './tuningProgress';
import type { StringTuning } from '../types';

/** Null where there is nothing to say. */
interface StepStatus { record: string; analysis: string | null; tune: string | null }

export interface StepInput {
  piano: Pick<Session, 'key_min' | 'key_max' | 'single_string_max' | 'double_string_max'>;
  /** Strings marked as tuned. */
  marks?: readonly StringTuning[];
  keyStatuses: NoteMap<KeyStatus>;
  results: NoteMap<Pick<AnalysisResult, 'f0_hz'>>;
  runs: TuningRun[];
  resultsLoaded: boolean;
  runsLoaded: boolean;
  /** Ids of the offered methods; null while the method list has not arrived. */
  offered: readonly string[] | null;
}

/** Whether Tune can follow one of the methods that have a curve: reference-only methods draw a curve but are not a target. */
export function isTuneTarget(methods: readonly string[], offered: readonly string[]): boolean {
  return methods.some((id) => offered.includes(id) && getMethod(id)?.tune_target !== false);
}

/** Whether there is a finished curve that Tune can follow. */
export function hasTuneTarget(runs: TuningRun[], offered: readonly string[]): boolean {
  return isTuneTarget(latestDoneRunsByAlgorithm(runs).map((r) => r.algorithm), offered);
}

/** Shown while the answer has not arrived: nothing is claimed either way. */
const LOADING = '…';

/**
 * The short status next to each step in the header: how far it is, what is still being calculated and what is missing.
 * That a step is ready is not said; the split into passed and doubtful is the keyboard legend's job.
 */
export function stepStatuses({ piano, keyStatuses, results, runs, resultsLoaded, runsLoaded, offered, marks = [] }: StepInput): StepStatus {
  const p = progressFromStatuses(piano, keyStatuses, results, resultsLoaded);
  // Recordings seen in the results but not yet in the statuses mean the statuses are still on their way.
  const statusesPending = !resultsLoaded || Object.keys(results).length > 0;
  const record = p.recorded > 0 ? `${p.recorded} of ${p.total}` : statusesPending ? LOADING : 'not started';

  if (!runsLoaded || offered === null) return { record, analysis: null, tune: null };
  const { running } = curveCounts(runs, offered);
  const analysis = running > 0 ? `${running} running` : null;
  const strings = tuningProgress(piano, marks);
  const missing = hasTuneTarget(runs, offered) ? null : 'needs a curve';
  return { record, analysis, tune: strings.done > 0 ? `${strings.done} of ${pianoSteps(piano).assumed ? 'about ' : ''}${strings.total} strings` : missing };
}
