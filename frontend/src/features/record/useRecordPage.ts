/** Everything the Record page knows and does; its parts only show it. */
import { useEffect } from 'react';
import { freeKeys, keyAfter, nextFree, nextMarked } from '../../shared/firstKeys';
import { useFirstKeys } from '../../shared/useFirstKeys';
import { useSettings } from '../../stores/settings';
import { useSessionStore } from '../../stores/session';
import { noteState, notMeasuredNotes } from '../../components/noteState';
import { formatMicError } from '../../audio/mic';
import { stringsApart } from '../../shared/stringsApart';
import { midiToEtFreq } from '../../utils/midi';
import { useOnsetDetector } from './useOnsetDetector';
import { nameOfPiano, useRecordingFlow } from './useRecordingFlow';
import { nextKey, type NextKey } from './nextKey';
import { useCurveButton } from './useCurveButton';
import { sameTarget } from './recordingMachine';
import { takeView } from './takeView';
import { recentVerdicts } from './recentVerdicts';

export const RECORD_DURATION_MS = 4000;

export function useRecordPage() {
  const piano = useSessionStore((s) => s.currentSession);
  const keyStatuses = useSessionStore((s) => s.keyStatuses);
  const midi = useSessionStore((s) => s.selectedMidi);
  const setSelectedMidi = useSessionStore((s) => s.setSelectedMidi);
  const results = useSessionStore((s) => s.analysisResults);
  const loaded = useSessionStore((s) => s.analysisResultsLoaded);
  const duplicateNotes = useSessionStore((s) => s.duplicateNotes);
  // Auto-advance is a preference: it lives in the settings drawer.
  const autoAdvance = useSettings((s) => s.autoAdvance);

  const noteIsDefault = useSessionStore((s) => s.noteIsDefault);
  const { first, marked: markedKeys } = useFirstKeys();
  const setRecordAllKeys = useSessionStore((s) => s.setRecordAllKeys);
  const curveButton = useCurveButton(first);

  const flow = useRecordingFlow({ autoAdvance, after: (take) => piano && keyAfter(take, first, piano, useSessionStore.getState().keyStatuses), durationMs: RECORD_DURATION_MS });
  const { state, phase, getHandle } = flow;

  // Where no key was chosen the page opens at the first marked one. Whether an extra key is needed is known only once the
  // last of them was measured: then it goes on by itself, to that one or else to the lowest key without a recording.
  const waitsForMore = autoAdvance && phase === 'saved' && state.saved?.midi === midi;
  const lowest = piano && (first?.ready || first?.tooFew || first?.all) ? nextFree(piano, keyStatuses, null) : null;
  const goTo = (noteIsDefault ? first?.left[0] : undefined)
    ?? (waitsForMore || (noteIsDefault && phase === 'idle') ? first?.extra ?? lowest : null);
  useEffect(() => { if (goTo !== null) setSelectedMidi(goTo); }, [goTo, setSelectedMidi]);

  // Listen for the onset only while a key is selected and the machine can record.
  // After every take (saved, cancelled, discarded) this re-arms the detector.
  const { startListening, stopListening } = useOnsetDetector(flow.onOnset);
  const armedMidi = flow.target?.midi ?? null;
  const armedSession = flow.target?.sessionId ?? null;
  useEffect(() => {
    if (armedMidi === null) {
      stopListening();
      return;
    }
    const handle = getHandle();
    if (!handle) return;
    startListening(handle, midiToEtFreq(armedMidi));
    return () => stopListening();
  }, [armedMidi, armedSession, state.micToken, startListening, stopListening, getHandle]);

  const here = piano && midi !== null ? { sessionId: piano.id, midi } : null;
  const status = midi === null ? undefined : keyStatuses[midi];
  const result = midi === null ? undefined : results[midi];
  const notMeasured = notMeasuredNotes(keyStatuses, results);
  const note = noteState({ status, notMeasured: midi !== null && notMeasured.has(midi) });
  const verdicts = recentVerdicts(state, piano?.id ?? null, midi, (m) => noteState({ status: keyStatuses[m], notMeasured: notMeasured.has(m) }));
  const { take } = state;
  const unrecorded = piano ? freeKeys(piano, keyStatuses).length : 0;
  const view = takeView({
    midi,
    phase,
    micOn: state.micOn,
    take: take && { midi: take.midi, trial: take.trial, otherPiano: take.sessionId === piano?.id ? null : nameOfPiano(take.sessionId) },
    micError: state.micError && formatMicError(state.micError),
    justSaved: sameTarget(state.saved, here),
    trial: piano?.mine === false,
    note,
    measured: result !== undefined,
    first,
    unrecorded,
  });

  // Until the recordings are known every key would look unrecorded, so nothing is offered.
  const marked = first && nextMarked(first, midi);
  // From a marked key it starts at the lowest, as auto-advance does.
  const from = midi !== null && first?.keys.includes(midi) ? null : midi;
  const next: NextKey | null = marked !== null ? { kind: 'record', midi: marked } : piano && loaded ? nextKey(piano, keyStatuses, results, midi, from) : null;

  return {
    piano,
    midi,
    phase,
    view,
    notice: state.notice,
    /** Something went wrong that must be told at once: the microphone, or a lost upload. */
    alert: state.micError !== null || take?.status === 'failed',
    uploadError: take?.status === 'failed' ? take.error : null,
    micOn: state.micOn,
    curve: sameTarget(flow.curve, here) ? flow.curve : null,
    duplicate: midi !== null && duplicateNotes.includes(midi),
    next,
    /** The keys to record first, while some are left. */
    first: first?.left.length ? first : null,
    /** The piano has no curve yet: the marked keys, or all keys, are being recorded for one. */
    beforeCurve: first !== null,
    /** The other way to go about it, while keys are marked or would be. */
    otherKeys: piano && first && markedKeys ? {
      label: first.all ? `Record only ${markedKeys.keys.length} keys` : 'Record all keys',
      choose: () => {
        setRecordAllKeys(piano.id, !first.all);
        setSelectedMidi(first.all ? nextMarked(markedKeys, null) : nextFree(piano, keyStatuses, null));
      },
    } : null,
    curveButton,
    keyStatuses,
    notMeasured,
    /** Where to go once every key has a recording, red or not; null before that. */
    compareLink: piano && loaded && unrecorded === 0 ? `/pianos/${piano.id}/analysis${midi === null ? '' : `?note=${midi}`}` : null,
    recordedCount: Object.keys(keyStatuses).length,
    last: { midi, status, result, note, loaded, verdicts, apart: midi === null ? null : stringsApart(midi, result, note, piano), onSelect: setSelectedMidi },
    select: setSelectedMidi,
    startMic: flow.startMic,
    stopMic: flow.stopMic,
    stopEarly: flow.stopEarly,
    cancel: () => { if (phase === 'recording') flow.cancelRecording(); else setSelectedMidi(null); },
    retry: flow.retry,
    discard: flow.discard,
  };
}

export type RecordPage = ReturnType<typeof useRecordPage>;
