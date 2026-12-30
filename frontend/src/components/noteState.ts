import type { AnalysisResult, KeyStatus, NoteMap } from '../types';

/**
 * The state of one note's recording, used by the keyboard and anywhere else a note's quality is shown.
 * Every state has a word, a mark and a colour, so colour is never the only source.
 */
export type NoteState =
  | 'notRecorded'   // the plain key
  | 'analysing'     // plain, with "…": the server is working
  | 'passed'        // green
  | 'estimated'     // green with "≈": passed, but the pitch rests on an assumed value
  | 'doubtful'      // red with "!"
  | 'notMeasured';  // grey with "×": recorded, but no usable value

export const NOTE_STATE_LABEL: Record<NoteState, string> = {
  notRecorded: 'not recorded',
  analysing: 'analyzing',
  passed: 'recording OK',
  estimated: 'recording OK, estimated',
  doubtful: 'recording doubtful',
  notMeasured: 'not measured',
};

/** The state as a check sees it: an estimated pitch has passed like any other. */
export const checkState = (state: NoteState): NoteState => (state === 'estimated' ? 'passed' : state);

/** The mark that says the state without colour; none where the plain or passed fill needs none. */
export const NOTE_MARK: Partial<Record<NoteState, string>> = {
  analysing: '…',
  estimated: '≈',
  doubtful: '!',
  notMeasured: '×',
};

/** Which key fill a state has: the suffix of the `pkey-` and `kswatch-` classes. */
export const NOTE_FILL: Record<NoteState, 'notRecorded' | 'passed' | 'doubtful' | 'notMeasured'> = {
  notRecorded: 'notRecorded',
  analysing: 'notRecorded',
  passed: 'passed',
  estimated: 'passed',
  doubtful: 'doubtful',
  notMeasured: 'notMeasured',
};

interface NoteStateInput {
  status: KeyStatus | undefined;
  /** Recorded but no usable value could be measured. */
  notMeasured?: boolean;
  /** The measurement assumed a value: it must not look measured. */
  estimated?: boolean;
}

export function noteState({ status, notMeasured, estimated }: NoteStateInput): NoteState {
  if (notMeasured) return 'notMeasured';
  switch (status) {
    case 'done': return estimated ? 'estimated' : 'passed';
    case 'suspect': return 'doubtful';
    case 'recording':
    case 'recorded':
    case 'analyzing': return 'analysing';
    default: return 'notRecorded';
  }
}

/**
 * Notes that were recorded and analysed but have no pitch (f0 null): the analysis could not measure
 * them. The server calls them "suspect"; here they are "not measured" (grey), not doubtful (red),
 * because there is no value to doubt.
 */
export function notMeasuredNotes(
  keyStatuses: NoteMap<KeyStatus>,
  results: NoteMap<Pick<AnalysisResult, 'f0_hz'>>,
): Set<number> {
  const out = new Set<number>();
  for (const [noteStr, status] of Object.entries(keyStatuses)) {
    const note = Number(noteStr);
    if (status === 'suspect' && results[note] !== undefined && results[note].f0_hz === null) out.add(note);
  }
  return out;
}

/** Notes whose pitch rests on an assumed value: it is an estimate. */
export function estimatedNotes(results: NoteMap<Pick<AnalysisResult, 'f0_estimated'>>): Set<number> {
  return new Set(Object.entries(results).filter(([, r]) => r.f0_estimated === true).map(([note]) => Number(note)));
}
