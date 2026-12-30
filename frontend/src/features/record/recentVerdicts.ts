/**
 * The verdicts that could be missed because another note is selected, mostly after auto-advance: the note just
 * recorded, and before it any take of this visit that turned out doubtful or without a pitch.
 */
import type { NoteState } from '../../components/noteState';
import type { RecState } from './recordingMachine';

export interface Verdict {
  midi: number;
  state: NoteState;
  /** True for the take saved last, until the next one starts. */
  just: boolean;
}

export interface RecentVerdicts {
  shown: Verdict[];
  /** Doubtful takes that are not named. */
  more: number;
}

const bad = (state: NoteState) => state === 'doubtful' || state === 'notMeasured';

/** The selected note is left out: the page already says everything about it. */
export function recentVerdicts(
  { justRecorded, savedTakes }: Pick<RecState, 'justRecorded' | 'savedTakes'>,
  sessionId: number | null,
  selected: number | null,
  stateOf: (midi: number) => NoteState,
): RecentVerdicts {
  const others = savedTakes
    .filter((t) => t.sessionId === sessionId && t.midi !== selected)
    .map((t) => ({ midi: t.midi, state: stateOf(t.midi), just: justRecorded?.sessionId === t.sessionId && justRecorded.midi === t.midi }));
  const doubts = others.filter((v) => bad(v.state));
  const latestDoubt = doubts[doubts.length - 1];
  const shown = [...(latestDoubt ? [latestDoubt] : []), ...others.filter((v) => v.just && v !== latestDoubt)];
  return { shown, more: Math.max(0, doubts.length - 1) };
}
