import type { NoteAccount, TuningRun } from '../types';
import { formatB } from './formatB';

type NoteRunStatus = NoteAccount['status'];
/** What a note is shown as: its status in the run, or a value calculated with the B of the stored analysis (CRI). */
export type ShownStatus = NoteRunStatus | 'stored_b';

type ReasonCode = NoteAccount['reasons'][number]['code'];
const has = (info: NoteAccount, ...codes: ReasonCode[]) => info.reasons.some((r) => codes.includes(r.code));

/** The run has a value for this key without a recording of it: calculated, not measured. */
export const isCalculated = (info: NoteAccount | undefined): boolean => !!info?.has_deviation && has(info, 'not_recorded');

/** The accounts of a run by MIDI number; absent for a run without any (not finished, or stored before there were). */
export function runNotes(run: Pick<TuningRun, 'notes'>): Record<number, NoteAccount> | undefined {
  return Object.keys(run.notes).length > 0 ? run.notes : undefined;
}

/**
 * What a note is drawn as. An "excluded" note that still has a value (the Zweving curve gives
 * doubtful notes a value from its model) is a model note, not a gap. A gap needs "no value".
 */
export function effectiveStatus(info: NoteAccount, algorithm: string): ShownStatus {
  if (info.status === 'filled' && has(info, 'stored_b_used')) return 'stored_b';
  if (info.status !== 'excluded' || !info.has_deviation) return info.status;
  // Only the Zweving curve has a model. For every other method a left-out note that still has a
  // value was filled in between its measured neighbours.
  return algorithm === 'modelled_b' ? 'model_only' : 'filled';
}

/** One short plain sentence per kind of note: the same wording in the legend, the tooltip and the table. */
export const STATUS_SENTENCE: Record<ShownStatus, string> = {
  used: 'Uses this note’s own measurement',
  filled: 'Worked out from the notes around it',
  stored_b: 'Uses the stiffness measured earlier',
  model_only: 'From the stiffness line of this piano',
  extrapolated: 'Beyond the measured notes: a guess',
  excluded: 'Left out',
  not_measured: 'No value: the method doesn’t reach this note',
};
export const AT_LIMIT_SENTENCE = 'At the limit of what this method allows';
const ANOMALY_TEXT = 'measured well, but its stiffness is far from this piano’s line; check this string';

/**
 * Plain-words status of a note in a run, with its reasons as the server words them. Each fact is said once: the reason
 * sentences stand for the flags that say the same, and for the status where they explain it. `doubtSaid`: the reasons
 * for doubt already stand beside these words, and are not given again.
 */
export function statusWords(info: NoteAccount | undefined, algorithm: string, { doubtSaid = false } = {}): string {
  if (!info) return 'status unknown';
  const shown = effectiveStatus(info, algorithm);
  const reasons = info.reasons
    .filter((r) => !(shown === 'stored_b' && r.code === 'stored_b_used'))
    .map((r) => (r.code === 'doubtful_recording' && !doubtSaid ? `doubtful recording: ${info.doubtful}` : r.text));
  let head = STATUS_SENTENCE[shown];
  const why = reasons.join('; ');
  if (shown === 'excluded' && why) head = `Left out: ${why}`;
  else if (shown === 'not_measured' && why) head = `No value: ${why}`;
  const parts = [head];
  if (why && shown !== 'excluded' && shown !== 'not_measured') parts.push(info.status === 'excluded' ? `left out: ${why}` : why);
  // Flagged, but the method did not give doubt as its reason: a remark.
  if (info.doubtful && !doubtSaid && !has(info, 'doubtful_recording')) parts.push(`doubtful recording: ${info.doubtful}`);
  if (info.low_confidence && !has(info, 'low_confidence_b')) parts.push('uncertain stiffness');
  if (info.at_limit && !has(info, 'search_limit', 'tolerance_edge')) parts.push(AT_LIMIT_SENTENCE.toLowerCase());
  if (info.b_anomaly && !has(info, 'b_anomaly')) parts.push(ANOMALY_TEXT);
  return parts.join('; ');
}

/** True when the run has no value to draw for this note: a gap in the line. */
export function hasNoValue(info: NoteAccount, algorithm: string): boolean {
  const st = effectiveStatus(info, algorithm);
  return st === 'excluded' || st === 'not_measured';
}

/** True when the note has a drawn value that is not a measurement (hollow point, dashed segment). */
export function isDerived(info: NoteAccount | undefined, algorithm: string): boolean {
  if (!info) return false;
  const st = effectiveStatus(info, algorithm);
  return st === 'filled' || st === 'stored_b' || st === 'extrapolated' || st === 'model_only';
}

/** "B assumed (too few partials)" when the stored analysis assumed B instead of measuring it. */
export function bAssumed(algorithmF0: string | null | undefined): boolean {
  return !!algorithmF0 && algorithmF0.split('+').includes('assumed_B');
}

/** "Stiffness (B) measured 0.000310, line 0.000290", or null when the note carries no model comparison. */
export function modelBWords(info: NoteAccount | undefined): string | null {
  if (!info || info.model_B === null) return null;
  return info.B !== null ? `Stiffness (B) measured ${formatB(info.B)}, line ${formatB(info.model_B)}` : `Stiffness line (B) ${formatB(info.model_B)}`;
}
