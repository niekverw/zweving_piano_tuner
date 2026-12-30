import { noteState, notMeasuredNotes } from '../../components/noteState';
import { nextFree } from '../../shared/firstKeys';
import type { AnalysisResult, KeyStatus, NoteMap, Session } from '../../types';

export interface NextKey {
  /** 'redo': recorded but doubtful or not measured. 'record': no recording yet. */
  kind: 'redo' | 'record';
  midi: number;
}

/**
 * The key to go to next: the first one above the current key (wrapping round) that needs recording again,
 * or else one that has not been recorded. From a key that is itself red or gray the unrecorded ones come first, so
 * that a key that stays red does not keep anybody from going on. The current key is never offered. Null when there is none.
 * `from`: where the search for an unrecorded key starts, when that is not the current key; null for the lowest.
 */
export function nextKey(
  piano: Pick<Session, 'key_min' | 'key_max'>,
  keyStatuses: NoteMap<KeyStatus>,
  results: NoteMap<Pick<AnalysisResult, 'f0_hz'>>,
  current: number | null,
  from: number | null = current,
): NextKey | null {
  const { key_min: min, key_max: max } = piano;
  const count = max - min + 1;
  const start = current === null ? min : current + 1;
  const above = Array.from({ length: count }, (_, i) => min + ((((start - min + i) % count) + count) % count))
    .filter((midi) => midi !== current);
  const unmeasured = notMeasuredNotes(keyStatuses, results);
  const stateOf = (midi: number) => noteState({ status: keyStatuses[midi], notMeasured: unmeasured.has(midi) });

  const bad = (midi: number) => stateOf(midi) === 'doubtful' || stateOf(midi) === 'notMeasured';
  const redo = above.find(bad);
  const record = nextFree(piano, keyStatuses, from);
  if (redo !== undefined && !(record !== null && current !== null && bad(current))) return { kind: 'redo', midi: redo };
  return record === null ? null : { kind: 'record', midi: record };
}
