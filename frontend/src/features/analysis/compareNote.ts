import { noteState, type NoteState } from '../../components/noteState';
import type { FieldState } from '../../components/Field';
import { centsWords } from '../../shared/centsWords';
import { bConfidenceOf, formatB } from '../../shared/formatB';
import { ET_ID } from '../../shared/targetChoice';
import { stringsApartText } from '../../shared/stringsApart';
import { isCalculated, modelBWords, statusWords } from '../../shared/runNotes';
import type { AnalysisResult, KeyStatus, NoteMap } from '../../types';
import { centsToHz } from '../../utils/cents';
import { midiToEtFreq, midiToNoteName } from '../../utils/midi';
import { atPitch } from '../../shared/pianoPitch';
import type { Series } from './chartMath';

interface CurveValue {
  cents: number | null;
  hz: number | null;
  /** What the run did with the note; empty for a curve that is not calculated from this piano. */
  words: string;
  modelB: string | null;
}

export interface NoteDetail {
  name: string;
  state: NoteState;
  /** The field's colour: passed recordings can be acted on, anything else waits. */
  field: FieldState;
  /** What the recording check said, once for the note; null when it passed without a remark. */
  sentence: string | null;
  /** The sentence is about something that does not change the result. */
  remark: boolean;
  /** `text` is the cents with their sign and margin; null when nothing was measured. */
  asRecorded: { text: string | null; hz: number | null; estimated: boolean };
  /** What the curve used for tuning asks for, drawn or not; null when it has no value here. */
  tuneTo: { cents: number; hz: number } | null;
  /** `measured` is B in figures or "Not measured", null when not recorded; `fitted` is null without a fitted line here. */
  stiffness: { measured: string | null; lowConfidence: boolean; fitted: string | null };
  /** What each curve says, by method; another stretch of a method by `method-stretch`. */
  curves: Record<string, CurveValue>;
}

interface NoteDetailInput {
  midi: number;
  series: readonly Series[];
  /** What the meter on Tune uses. */
  followed: string | null;
  keyStatuses: NoteMap<KeyStatus>;
  analysisResults: NoteMap<AnalysisResult>;
  /** The pitch of the piano (A4, Hz). */
  a4?: number;
  state: NoteState | undefined;
  /** The B of the fitted line at this note. */
  fittedB?: number;
  /** Cents between two of its strings (stringsApart); null or left out when nothing was noticed. */
  apart?: number | null;
}

const SENTENCE: Record<NoteState, string | null> = {
  notRecorded: 'This note hasn’t been recorded.',
  analysing: 'The recording is being analyzed.',
  passed: null,
  estimated: null,
  doubtful: 'The recording failed a check.',
  notMeasured: 'No pitch could be measured.',
};

const CALCULATED = 'This note hasn’t been recorded. Its target is calculated from the other notes.';

/** Everything the Compare page says about the selected note: how it was recorded and what each curve asks for. */
export function noteDetail({ midi, series, followed, keyStatuses, analysisResults, a4 = 440, state = noteState({ status: keyStatuses[midi] }), fittedB, apart = null }: NoteDetailInput): NoteDetail {
  // Its cents count from the piano's pitch, as the curves do.
  const result = analysisResults[midi] && atPitch(analysisResults[midi], a4);
  // Why it is doubtful, as the server words it, or the remark on a passed one.
  const said = result?.error_message ?? (apart === null ? null : stringsApartText(apart));
  const passed = state === 'passed' || state === 'estimated';
  const estimatedPitch = result?.f0_estimated === true;
  const pitch = result ? centsWords(result) : null;
  const et = midiToEtFreq(midi, a4);
  const recorded = result?.cents_deviation ?? null;

  const curves = Object.fromEntries(series.map((s): [string, CurveValue] => {
    const cents = s.values[midi] ?? null;
    const account = s.notes?.[midi];
    // The doubt is already given in the bar; each curve then only says that it left the note out.
    const words = s.notes ? statusWords(account, s.id, { doubtSaid: said !== null && !passed }) : '';
    return [s.variant === undefined ? s.id : `${s.id}-${s.variant}`, { cents, hz: cents === null ? null : centsToHz(et, cents), words, modelB: modelBWords(account) }];
  }));
  const account = series.find((s) => s.id === followed && s.variant === undefined)?.notes?.[midi];
  const target = followed === ET_ID ? 0 : followed === null ? null : curves[followed]?.cents ?? null;

  return {
    name: midiToNoteName(midi),
    state,
    field: passed ? 'act' : 'wait',
    sentence: said ?? (state === 'notRecorded' && target !== null && isCalculated(account) ? CALCULATED : SENTENCE[state]),
    remark: passed && said !== null,
    asRecorded: { text: pitch ? `${estimatedPitch ? '≈ ' : ''}${pitch.value}${pitch.margin ? ` ${pitch.margin}` : ''}` : null, hz: recorded === null ? null : centsToHz(et, recorded), estimated: estimatedPitch },
    tuneTo: target === null ? null : { cents: target, hz: centsToHz(et, target) },
    stiffness: {
      measured: !result ? null : result.B == null ? 'Not measured' : formatB(result.B),
      lowConfidence: !!result && bConfidenceOf(result) === 'low',
      fitted: fittedB === undefined ? null : formatB(fittedB),
    },
    curves,
  };
}
