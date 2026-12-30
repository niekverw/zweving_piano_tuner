/**
 * What somebody tried on a piano that is not theirs: takes, marks, the string layout, the choice for tuning and curves. Kept here only, per
 * piano, until the page is reloaded; the server stores none of it. The session store shows it over what is stored.
 */
import type { AnalysisResult, NoteMap, Session, SessionUpdate, StringTuning, TryResult, TuningRun } from '../types';

interface TriedTake { status: TryResult['status']; result: AnalysisResult; url: string }

interface Trial {
  takes: NoteMap<TriedTake>;
  /** Every mark as it stands here, once one was changed; until then the stored ones. */
  marks: StringTuning[] | null;
  /** What was changed of the piano itself. */
  changes: Pick<SessionUpdate, 'single_string_max' | 'double_string_max' | 'tune_to' | 'stretch'>;
  runs: TuningRun[];
}

const trials = new Map<number, Trial>();

/** What was tried on this piano; null on the person's own, where everything is stored. */
export function trialOf(piano: Pick<Session, 'id' | 'mine'> | null): Trial | null {
  if (!piano || piano.mine) return null;
  let trial = trials.get(piano.id);
  if (!trial) trials.set(piano.id, trial = { takes: {}, marks: null, changes: {}, runs: [] });
  return trial;
}

/** The piano as it is shown: with what was tried. */
export function withTried(piano: Session): Session {
  const trial = trialOf(piano);
  return trial ? { ...piano, ...trial.changes } : piano;
}

export function keepTake(trial: Trial, midi: number, sound: Blob, { status, result }: TryResult): void {
  const old = trial.takes[midi];
  if (old) URL.revokeObjectURL(old.url);
  trial.takes[midi] = { status, result, url: URL.createObjectURL(sound) };
}
