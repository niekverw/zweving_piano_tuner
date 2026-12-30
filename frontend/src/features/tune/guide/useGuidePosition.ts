import { useEffect, useMemo, useState } from 'react';
import { useSearchParams } from 'react-router';
import { useSessionStore } from '../../../stores/session';
import { STRING_NAMES, type StringName } from '../../../shared/strings';
import { findStep, guideReducer, resumeStep, stepForNote, type GuideAction, type GuideState } from '../../../shared/guideOrder';
import { markedStrings, pianoSteps } from '../../../shared/tuningProgress';

/**
 * The one note and string of the Tune page, also kept in the URL (`?note=&string=`) so that a reload returns to it. The
 * note is the selected key (keyboard, URL, "Switch to"); Next, Back and Continue move it in the guided order. On arrival
 * with no note chosen, the guide resumes at the first string not marked.
 */
export function useGuidePosition() {
  const piano = useSessionStore((s) => s.currentSession);
  const selectedMidi = useSessionStore((s) => s.selectedMidi);
  const noteIsDefault = useSessionStore((s) => s.noteIsDefault);
  const setSelectedMidi = useSessionStore((s) => s.setSelectedMidi);
  const marks = useSessionStore((s) => s.tuningMarks);
  const marksState = useSessionStore((s) => s.tuningMarksState);
  const [params, setParams] = useSearchParams();

  const { steps, assumed } = useMemo(() => (piano ? pianoSteps(piano) : { steps: [], assumed: false }), [piano]);
  const done = useMemo(() => markedStrings(marks), [marks]);

  const [state, setState] = useState<GuideState | null>(null);
  const start = (midi: number, string: StringName): GuideState => ({ current: { midi, string }, leftAt: null, trail: [] });

  // On arrival the URL's note is selected a moment later (PianoRoute): the guide starts from that one, not before. It
  // also waits for the marks, which say which string of a note comes next.
  const urlNote = Number(params.get('note') ?? NaN);
  const urlString = STRING_NAMES.find((n) => n === params.get('string'));
  const waiting = state === null && (marksState === 'loading' || (steps.some((s) => s.midi === urlNote) && urlNote !== selectedMidi));
  // Only a reload has a string in the URL; without one, the note a piano opens with is nobody's choice.
  const resuming = state === null && noteIsDefault && urlString === undefined;

  useEffect(() => {
    if (waiting || !resuming) return;
    const step = resumeStep(steps, done) ?? steps[0];
    if (!step) return;
    setState(start(step.midi, step.string));
    setSelectedMidi(step.midi);
  }, [waiting, resuming, steps, done, setSelectedMidi]);

  // The selected key leads: another one moves the guide there. Adjusted during render, so no frame shows the old note.
  let current = state;
  if (!waiting && !resuming && selectedMidi !== null && steps.length > 0 && state?.current.midi !== selectedMidi) {
    if (state === null) {
      const step = stepForNote(steps, selectedMidi, done);
      current = step && start(step.midi, urlNote === selectedMidi && urlString ? urlString : step.string);
    } else {
      current = guideReducer(state, { type: 'chooseNote', midi: selectedMidi }, steps, done);
    }
    if (current !== state) setState(current);
  }

  const dispatch = (action: GuideAction) => {
    if (!current) return;
    // Read the marks afresh: Next may follow a mark saved a moment ago.
    const next = guideReducer(current, action, steps, markedStrings(useSessionStore.getState().tuningMarks));
    if (next === current) return;
    setState(next);
    if (next.current.midi !== selectedMidi) setSelectedMidi(next.current.midi);
  };

  const step = current && selectedMidi !== null ? findStep(steps, current.current, done) : null;

  // After PianoRoute has put the note there, so the two writes do not undo each other.
  const writeString = step !== null && params.get('note') === String(step.midi) && urlString !== step.string ? step.string : null;
  useEffect(() => {
    if (writeString === null) return;
    setParams((p) => { const n = new URLSearchParams(p); n.set('string', writeString); return n; }, { replace: true });
  }, [writeString, setParams]);

  return {
    step,
    /** How many strings each note has is a proposal, not stored for this piano. */
    assumed,
    /** Every string is marked. */
    finished: steps.length > 0 && resumeStep(steps, done) === null,
    continueMidi: current?.leftAt?.midi ?? null,
    next: () => dispatch({ type: 'next' }),
    back: () => dispatch({ type: 'back' }),
    resume: () => dispatch({ type: 'continue' }),
    chooseString: (string: StringName) => dispatch({ type: 'chooseString', string }),
  };
}
