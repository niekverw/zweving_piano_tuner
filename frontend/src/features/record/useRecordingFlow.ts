import { useCallback, useEffect, useRef, useState, useSyncExternalStore } from 'react';
import * as api from '../../api/client';
import { useInputStore } from '../../stores/input';
import { useSessionStore } from '../../stores/session';
import { midiToNoteName } from '../../utils/midi';
import { useAudioContext, type AudioHandle } from '../../audio/useAudioContext';
import { micError, type MicError } from '../../audio/mic';
import { hears, RESTART_PAUSE_MS, watchMicrophone } from '../../audio/watchMicrophone';
import { useAudioRecorder, type RecordedTake } from '../../audio/useAudioRecorder';
import {
  canRecord, createRecStore, nextMidiAfterSave, phaseOf,
  type RecPhase, type RecState, type Take, type Target,
} from './recordingMachine';
import { addSound, newCurve, type TakeCurve } from './takeCurve';

/** The name of a piano, whether or not it is the open one. */
export function nameOfPiano(id: number): string {
  const { currentSession, sessions } = useSessionStore.getState();
  return (currentSession?.id === id ? currentSession : sessions.find((p) => p.id === id))?.name ?? `piano ${id}`;
}

/** How far the audio may stay behind the clock during a take. More is a hole; small differences are how both are read. */
const MAX_LAG_S = 0.5;
/** A take with a hole in it is never saved: it would replace a good one. */
const INTERRUPTED = 'Recording discarded: the microphone was interrupted.';

interface Options {
  autoAdvance: boolean;
  /** The key to go to after this take was saved; null to stay. */
  after: (take: Take) => number | null;
  durationMs: number;
}

interface RecordingFlow {
  state: RecState;
  phase: RecPhase;
  /** True when a detected onset will start a recording. */
  armed: boolean;
  /** The loudness of the latest take, also after it has ended; null before the first one. */
  curve: TakeCurve | null;
  /** The key the machine is waiting for, when armed. */
  target: Target | null;
  getHandle(): AudioHandle | null;
  /** Reducer-guarded reaction to an onset detected by the onset detector. */
  onOnset(): void;
  startMic(): void;
  stopMic(): void;
  /** Discard the take in progress (does not touch the selection). */
  cancelRecording(): void;
  /** Finish the take in progress now. */
  stopEarly(): void;
  retry(): void;
  discard(): void;
}

/**
 * Wires the pure recording state machine to the microphone, the recorder, the
 * upload and the selection in the session store. All asynchronous results are
 * checked against the machine's current state before they are used.
 */
export function useRecordingFlow({ autoAdvance, after, durationMs }: Options): RecordingFlow {
  const [store] = useState(() => createRecStore());
  const state = useSyncExternalStore(store.subscribe, store.getState);
  const [curve, setCurve] = useState<TakeCurve | null>(null);

  const optionsRef = useRef({ autoAdvance, after, durationMs });
  useEffect(() => { optionsRef.current = { autoAdvance, after, durationMs }; });

  const disposedRef = useRef(false);
  useEffect(() => {
    disposedRef.current = false;
    return () => { disposedRef.current = true; };
  }, []);

  const audio = useAudioContext();
  const audioRef = useRef(audio);
  useEffect(() => { audioRef.current = audio; });

  const uploadTake = useCallback(async (take: Take) => {
    const { id, attempt } = take;
    // Read now: a failure may only arrive after this piano has been left.
    const pianoName = nameOfPiano(take.sessionId);
    try {
      if (take.trial) {
        const tried = await api.tryRecording(take.midi, take.blob);
        useSessionStore.getState().takeTried(take.sessionId, take.blob, tried);
      } else {
        const saved = await api.uploadRecording(take.sessionId, take.midi, take.blob);
        // The new take replaces the old file at the same URL: version it now, before the next poll.
        const store = useSessionStore.getState();
        if (store.currentSession?.id === take.sessionId) {
          store.recordingSaved(take.midi, saved?.updated_at ?? `t${Date.now()}`);
        }
      }
    } catch (e) {
      const message = api.errorMessage(e);
      if (api.isRefused(e)) void useSessionStore.getState().reloadPiano();
      store.dispatch({ type: 'upload/fail', takeId: id, attempt, error: message });
      if (disposedRef.current && !take.trial) {
        // Nobody is looking at this panel any more: do not lose the failure silently.
        useSessionStore.getState().setError(`Recording of ${midiToNoteName(take.midi)} on “${pianoName}” wasn’t saved: ${message}`);
      }
      return;
    }
    const before = store.getState();
    const after = store.dispatch({ type: 'upload/ok', takeId: id, attempt });
    const accepted = before !== after;
    const sessionStore = useSessionStore.getState();
    // Both: the status of the new take, and the loads that `recordingSaved` set aside.
    void sessionStore.pollAnalysisStatus();
    void sessionStore.loadAnalysisResults();
    if (!accepted || disposedRef.current) return;
    // Auto-advance only if the user is still on the note that was just saved.
    const selected = sessionStore.currentSession && sessionStore.selectedMidi !== null
      ? { sessionId: sessionStore.currentSession.id, midi: sessionStore.selectedMidi }
      : null;
    const keyMax = sessionStore.currentSession?.key_max ?? take.midi;
    const next = nextMidiAfterSave({
      saved: take, selected, autoAdvance: optionsRef.current.autoAdvance, keyMax, after: optionsRef.current.after(take),
    });
    if (next !== null) sessionStore.setSelectedMidi(next);
  }, [store]);

  /** Seconds between the clock and that of the audio when the take began. */
  const clockAtStart = useRef(0);
  const recorder = useAudioRecorder({
    onTake: (t: RecordedTake) => {
      // Taken away without an event: it does not hear now, or its clock stood still for a while (a phone that slept).
      const { handle } = audio;
      const lag = handle ? Date.now() / 1000 - handle.ctx.currentTime - clockAtStart.current : 0;
      if (handle && (!hears(handle) || lag > MAX_LAG_S)) { store.dispatch({ type: 'rec/error', message: INTERRUPTED }); return; }
      const { currentSession, keyStatuses } = useSessionStore.getState();
      const trial = currentSession?.id === t.sessionId && !currentSession.mine;
      store.dispatch({ type: 'rec/done', take: { ...t, trial, redone: keyStatuses[t.midi] !== undefined } });
      const take = store.getState().take;
      if (take && take.sessionId === t.sessionId && take.midi === t.midi && take.status === 'uploading') void uploadTake(take);
    },
    onError: (message) => { store.dispatch({ type: 'rec/error', message }); },
    onSound: (samples, sampleRate) => setCurve((c) => (c ? addSound(c, samples, sampleRate) : c)),
  });
  const recorderRef = useRef(recorder);
  useEffect(() => { recorderRef.current = recorder; });

  // Keep the machine's idea of "the selected key" in sync with the store.
  const sessionId = useSessionStore((s) => s.currentSession?.id ?? null);
  const selectedMidi = useSessionStore((s) => s.selectedMidi);
  useEffect(() => {
    const target = sessionId !== null && selectedMidi !== null ? { sessionId, midi: selectedMidi } : null;
    const hadRec = store.getState().rec !== null;
    store.dispatch({ type: 'target/set', target });
    if (hadRec && store.getState().rec === null) recorderRef.current.cancel();
  }, [sessionId, selectedMidi, store]);

  // Keep a short rolling buffer for the selected note, so a take starts a little before the attack.
  // Declared after the effect above, so a key change cancels the old take before the new buffer starts.
  const micReady = state.micOn && state.micReady;
  const micToken = state.micToken;
  useEffect(() => {
    const handle = audioRef.current.handle;
    if (micReady && handle && sessionId !== null && selectedMidi !== null) {
      recorderRef.current.arm(handle, { sessionId, midi: selectedMidi });
    } else {
      recorderRef.current.disarm();
    }
  }, [micReady, micToken, sessionId, selectedMidi]);

  const startMic = useCallback(() => {
    if (store.getState().micOn) return;
    store.dispatch({ type: 'mic/open' });
    const token = store.getState().micToken;
    void audioRef.current.open().then((res) => {
      if (res.ok) store.dispatch({ type: 'mic/ready', token });
      else if (!res.cancelled) store.dispatch({ type: 'mic/failed', token, error: res.error });
    });
  }, [store]);

  const closeMic = useCallback((error?: MicError) => {
    recorderRef.current.cancel();
    store.dispatch({ type: 'mic/close', error });
    audioRef.current.close();
  }, [store]);
  const stopMic = useCallback(() => closeMic(), [closeMic]);

  // After a call or a locked screen: start again by itself, once; after that the person has to press.
  const restartedAt = useRef(-Infinity);
  useEffect(() => {
    const handle = audioRef.current.handle;
    if (!micReady || !handle) return;
    const onBreak = () => {
      if (store.getState().rec === null) return;
      recorderRef.current.cancel();
      store.dispatch({ type: 'rec/error', message: INTERRUPTED });
    };
    return watchMicrophone(handle, { onBreak, onLost: (unplugged) => {
      if (unplugged || performance.now() - restartedAt.current < RESTART_PAUSE_MS) { closeMic(micError('interrupted')); return; }
      restartedAt.current = performance.now();
      closeMic();
      startMic();
    } });
  }, [micReady, micToken, startMic, closeMic, store]);

  const cancelRecording = useCallback(() => {
    recorderRef.current.cancel();
    store.dispatch({ type: 'rec/cancel' });
  }, [store]);

  const stopEarly = useCallback(() => { recorderRef.current.stop(); }, []);

  const onOnset = useCallback(() => {
    const handle = audioRef.current.handle;
    if (!handle || !canRecord(store.getState())) return;
    store.dispatch({ type: 'onset' });
    const rec = store.getState().rec;
    if (!rec) return;
    setCurve(newCurve(rec));
    clockAtStart.current = Date.now() / 1000 - handle.ctx.currentTime;
    recorderRef.current.start(handle, rec, optionsRef.current.durationMs);
  }, [store]);

  const retry = useCallback(() => {
    store.dispatch({ type: 'upload/retry' });
    const take = store.getState().take;
    if (take && take.status === 'uploading') void uploadTake(take);
  }, [store, uploadTake]);

  const discard = useCallback(() => { store.dispatch({ type: 'take/discard' }); }, [store]);

  // Leaving the screen: drop any recording in progress and release the microphone.
  useEffect(() => () => {
    recorderRef.current.cancel();
    audioRef.current.close();
  }, []);

  // The REC light in the header follows the real phase.
  const isRecording = phaseOf(state) === 'recording';
  useEffect(() => {
    useInputStore.getState().setRecording(isRecording);
    return () => useInputStore.getState().setRecording(false);
  }, [isRecording]);

  const armed = canRecord(state);
  return {
    state,
    phase: phaseOf(state),
    curve,
    armed,
    target: armed ? state.target : null,
    getHandle: () => audioRef.current.handle,
    onOnset, startMic, stopMic, cancelRecording, stopEarly, retry, discard,
  };
}
