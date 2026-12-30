import type { NoteMap, TuningRun } from '../../types';
import { latestRunsByAlgorithm, newerRecordings, TOO_FEW, tooFewNotes, type PreferredProfiles } from '../../methods/runs';
import { methodName } from '../../methods';

export type CurveStatusKind = 'loading' | 'needMore' | 'notRun' | 'running' | 'failed' | 'outOfDate' | 'upToDate';
/** What the button next to the line does: start all methods, start them again, or retry after a failure. */
type CurveAction = 'analyse' | 'reanalyse' | 'retry' | null;

interface CurveStatus {
  kind: CurveStatusKind;
  /** The one line shown above the chart, with the reason first; null when there is nothing to say: up to date. */
  text: string | null;
  action: CurveAction;
}

export interface CurveStatusInput {
  /** False on somebody else's piano: its notes cannot be measured again, only its curves calculated again. */
  mine?: boolean;
  /** False until the runs of the piano arrived: then nothing can be said about them yet. */
  loaded?: boolean;
  /** False until the note measurements arrived: whether the curves are out of date depends on them. */
  notesLoaded?: boolean;
  /** Every run of the piano (the latest of each method is used). */
  runs: readonly TuningRun[];
  /** The methods the app starts, in order. */
  offeredIds: readonly string[];
  /** Notes whose analysis the server marks out of date (measurement settings changed). */
  outOfDateResults: number;
  /** Progress while out-of-date notes are measured again, before the curves are run. */
  remeasuring?: { done: number; total: number } | null;
  /** When each note's recording was last saved. */
  recordingVersions: NoteMap<string>;
  /** Notes with a usable recording. */
  recordedCount: number;
  /** How many of those to ask for before anything is calculated. */
  neededCount: number;
  /** The profile to read each method's runs from (the chosen stretch), and the server's default profile name. */
  preferred?: PreferredProfiles;
  defaultProfile?: string;
}

/** How one method stands, from its latest run: nothing to say when it is finished and current. */
export function methodState(run: TuningRun | undefined): { text: string | null; action: string | null } {
  if (!run) return { text: 'No curve yet.', action: 'Calculate' };
  if (run.status === 'pending' || run.status === 'running') return { text: 'Calculating…', action: null };
  if (tooFewNotes(run)) return { text: run.error_message, action: 'Recalculate' };
  if (run.status === 'failed') return { text: `Failed${run.error_message ? `: ${run.error_message}` : '.'}`, action: 'Try again' };
  return { text: null, action: run.out_of_date === true ? 'Recalculate' : null };
}

const plural = (n: number, one: string, many: string) => `${n} ${n === 1 ? one : many}`;

/**
 * The one state of the curves, for the whole page. Order of importance: still loading, not enough notes, running,
 * failed, out of date (with its reason), not enough notes for some methods, up to date. The curves are out of date when any offered
 * method is, when a note's analysis is, or when a note was recorded after the latest run.
 */
export function curveStatus(input: CurveStatusInput): CurveStatus {
  const { offeredIds, outOfDateResults, recordingVersions, recordedCount, neededCount } = input;
  const latest = latestRunsByAlgorithm(input.runs, input.preferred, input.defaultProfile).filter((r) => offeredIds.includes(r.algorithm));

  const active = latest.filter((r) => r.status === 'pending' || r.status === 'running');
  const finished = latest.filter((r) => r.status === 'done' || r.status === 'failed');
  const waiting = latest.filter(tooFewNotes).sort((a, b) => offeredIds.indexOf(a.algorithm) - offeredIds.indexOf(b.algorithm));
  const failed = latest.filter((r) => r.status === 'failed' && !tooFewNotes(r));
  const done = latest.filter((r) => r.status === 'done');

  if (input.loaded === false && input.runs.length === 0) return { kind: 'loading', text: 'Loading curves…', action: null };

  if (input.remeasuring) return { kind: 'running', text: `Measuring notes again ${input.remeasuring.done}/${input.remeasuring.total}…`, action: null };
  if (recordedCount < neededCount && done.length === 0 && active.length === 0) {
    return { kind: 'needMore', text: `Record ${neededCount - recordedCount} more notes (${recordedCount}/${neededCount})`, action: null };
  }
  if (active.length > 0) return { kind: 'running', text: `Calculating ${finished.length}/${offeredIds.length}…`, action: null };
  if (failed.length > 0) {
    // The error is part of the line: this is the only place it is shown.
    const why = (r: TuningRun) => (r.error_message ? `: ${r.error_message}` : '');
    const text = failed.length === 1
      ? `${methodName(failed[0].algorithm)} failed${why(failed[0])}`
      : `${failed.length} methods failed${failed.some((r) => r.error_message) ? `. ${failed.map((r) => `${methodName(r.algorithm)}${why(r)}`).join('; ')}` : ''}`;
    return { kind: 'failed', text, action: 'retry' };
  }
  if (done.length > 0 && input.notesLoaded === false) return { kind: 'loading', text: 'Checking the curves…', action: null };
  if (finished.length === 0) return { kind: 'notRun', text: 'No curves yet', action: 'analyse' };

  const lastRunAt = finished.reduce((max, r) => (r.created_at > max ? r.created_at : max), finished[0].created_at);
  const newNotes = newerRecordings(lastRunAt, recordingVersions);
  const out = (reason: string, action: CurveAction = 'reanalyse'): CurveStatus => ({ kind: 'outOfDate', text: `Curves out of date: ${reason}`, action });
  if (newNotes > 0) return out(`${plural(newNotes, 'newer recording', 'newer recordings')}`);
  if (done.some((r) => r.out_of_date === true)) return out('the calculation has changed');
  if (outOfDateResults > 0) return out('the calculation has changed', input.mine === false ? null : 'reanalyse');
  if (waiting.length > 0) {
    return { kind: 'needMore', text: TOO_FEW + waiting.map((r) => `${methodName(r.algorithm)}: ${r.error_message!.slice(TOO_FEW.length)}`).join(' '), action: null };
  }
  return { kind: 'upToDate', text: null, action: null };
}
