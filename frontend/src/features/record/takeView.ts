/** What the take field says: its state, its word and the line under it. */
import type { FieldState } from '../../components/Field';
import type { NoteState } from '../../components/noteState';
import { midiToNoteName } from '../../utils/midi';
import type { FirstKeys } from '../../shared/firstKeys';
import type { RecPhase } from './recordingMachine';

export type TakeIcon = 'tick' | 'no' | 'recording' | 'mic';

interface TakeView { field: FieldState; icon: TakeIcon | null; word: string; line: string }

interface TakeSituation {
  midi: number | null;
  phase: RecPhase;
  micOn: boolean;
  /** The take that is uploading or failed, with the name of its piano when that is not the open one. */
  take: { midi: number; otherPiano: string | null; trial: boolean } | null;
  /** Why the microphone could not be used, in words. */
  micError: string | null;
  /** True from the upload of a take of this note until the next take or another key. */
  justSaved: boolean;
  /** The open piano is somebody else's: a take is measured, not saved. */
  trial: boolean;
  /** The recording check of the selected note. */
  note: NoteState;
  /** True once the measurement of the selected note has arrived. */
  measured: boolean;
  /** The keys to record first, while there is no curve. */
  first: FirstKeys | null;
  /** How many keys have no recording. */
  unrecorded: number;
}

const view = (field: FieldState, icon: TakeIcon | null, word: string, line: string): TakeView => ({ field, icon, word, line });

export function takeView({ midi, phase, micOn, take, micError, justSaved, trial, note, measured, first, unrecorded }: TakeSituation): TakeView {
  if (midi === null) return view('act', null, 'Choose a key', 'Click the key you want to record.');
  const name = midiToNoteName(midi);
  if (take) {
    const which = `${midiToNoteName(take.midi)}${take.otherPiano ? ` on “${take.otherPiano}”` : ''}`;
    if (take.trial) {
      return phase === 'failed'
        ? view('wait', 'no', 'No result', `${which} couldn’t be measured.`)
        : view('act', null, 'Measuring', `Measuring ${which}…`);
    }
    return phase === 'failed'
      ? view('wait', 'no', 'Not saved', `${which} wasn’t saved.`)
      : view('act', null, 'Saving', `Saving ${which}…`);
  }
  if (micError) return view('wait', 'no', 'No mic', micError);
  if (phase === 'recording') return view('act', 'recording', 'Recording', 'Let it ring for 4 seconds.');
  // Once the marked keys are done, on whatever key is next.
  const marksDone = first?.ready ? (unrecorded === 0 ? 'You can tune now.' : 'You can tune now. More keys help, especially where copper strings change to steel.')
    : first?.tooFew ? 'The curve needs more good recordings. Record more keys, or the doubtful ones again.' : null;
  if (justSaved) {
    const line = marksDone ?? (trial ? `Tried ${name}, not saved.${micOn ? ' Play it to try again.' : ''}` : micOn ? `Saved ${name}. Play it to record again.` : `Saved ${name}.`);
    if (!measured || note === 'analysing' || note === 'notRecorded') return view('act', null, 'Analyzing', line);
    if (note === 'doubtful') return view('wait', 'no', 'Doubtful', line);
    if (note === 'notMeasured') return view('wait', 'no', 'Not measured', line);
    return view('good', 'tick', 'Recording OK', line);
  }
  if (phase === 'opening') return view('act', 'mic', 'Opening', 'Allow the microphone if the browser asks.');
  const oneMore = midi === first?.extra ? 'The curve needs more good recordings, so record this key too.' : marksDone;
  if (!micOn) return view('act', 'mic', 'Mic off', oneMore ?? (first?.left.length ? `Record the ${first.keys.length} marked keys first. Then you can tune.` : 'Start the mic to record.'));
  return view('act', null, `Play ${name}`, oneMore ?? 'Recording starts when you play.');
}
