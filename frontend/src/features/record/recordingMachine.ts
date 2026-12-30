/**
 * Pure state machine for the record -> upload workflow.
 *
 *   idle -> opening -> listening -> recording -> uploading -> saved
 *                                                   \-> failed -(retry)-> uploading
 *                                                              \-(discard)-> listening
 *   any mic failure -> micError
 *
 * "saved" means: the last take is stored and the machine is ready to record again.
 * A take carries the piano and note it was recorded for. Nothing is ever
 * uploaded for "whatever key is selected now".
 */
import type { MicError } from '../../audio/mic';

export interface Target {
  sessionId: number;
  midi: number;
}

export interface Take extends Target {
  id: number;
  blob: Blob;
  /** Measured and not saved: the piano was somebody else's when this was recorded. Fixed then, so a retry never drops a take that was to be saved. */
  trial: boolean;
  /** The key already had a recording. Fixed then too: once this take is saved, every key in hand has one. */
  redone: boolean;
  attempt: number;
  status: 'uploading' | 'failed';
  error: string | null;
}

export type RecPhase =
  | 'idle'
  | 'opening'
  | 'listening'
  | 'recording'
  | 'uploading'
  | 'saved'
  | 'failed'
  | 'micError';

export interface RecState {
  micOn: boolean;
  micReady: boolean;
  /** Bumped by every mic open/close; results of older requests are ignored. */
  micToken: number;
  micError: MicError | null;
  /** The key the user currently has selected. */
  target: Target | null;
  /** Take being captured right now (fixed when recording started). */
  rec: Target | null;
  /** Finished take that is uploading or failed to upload. */
  take: Take | null;
  /** Last successfully saved note; cleared when the selection changes. */
  saved: Target | null;
  /** The last saved note whatever is selected now, until the next take starts: its verdict is still to be seen. */
  justRecorded: Target | null;
  /** Every note saved while this page was open, newest last, so that a doubtful one is not missed. */
  savedTakes: Target[];
  /** One-line explanation of something that was discarded or went wrong. */
  notice: string | null;
  takeSeq: number;
}

export type RecEvent =
  | { type: 'mic/open' }
  | { type: 'mic/ready'; token: number }
  | { type: 'mic/failed'; token: number; error: MicError }
  | { type: 'mic/close'; error?: MicError }
  | { type: 'target/set'; target: Target | null }
  | { type: 'onset' }
  | { type: 'rec/done'; take: Target & Pick<Take, 'blob' | 'trial' | 'redone'> }
  | { type: 'rec/cancel' }
  | { type: 'rec/error'; message: string }
  | { type: 'upload/ok'; takeId: number; attempt: number }
  | { type: 'upload/fail'; takeId: number; attempt: number; error: string }
  | { type: 'upload/retry' }
  | { type: 'take/discard' };

export const initialRecState: RecState = {
  micOn: false,
  micReady: false,
  micToken: 0,
  micError: null,
  target: null,
  rec: null,
  take: null,
  saved: null,
  justRecorded: null,
  savedTakes: [],
  notice: null,
  takeSeq: 0,
};

export function sameTarget(a: Target | null, b: Target | null): boolean {
  return a !== null && b !== null && a.sessionId === b.sessionId && a.midi === b.midi;
}

export function phaseOf(s: RecState): RecPhase {
  if (s.take) return s.take.status;
  if (s.rec) return 'recording';
  if (s.micOn) {
    if (!s.micReady) return 'opening';
    return s.saved ? 'saved' : 'listening';
  }
  return s.micError ? 'micError' : 'idle';
}

/** True when a detected onset may start a recording. */
export function canRecord(s: RecState): boolean {
  return s.micOn && s.micReady && s.target !== null && s.rec === null && s.take === null;
}

export function recReducer(s: RecState, e: RecEvent): RecState {
  switch (e.type) {
    case 'mic/open':
      if (s.micOn) return s;
      return { ...s, micOn: true, micReady: false, micToken: s.micToken + 1, micError: null, notice: null };

    case 'mic/ready':
      if (!s.micOn || s.micReady || e.token !== s.micToken) return s;
      return { ...s, micReady: true };

    case 'mic/failed':
      if (!s.micOn || s.micReady || e.token !== s.micToken) return s;
      return { ...s, micOn: false, micError: e.error };

    case 'mic/close':
      return {
        ...s,
        micOn: false,
        micReady: false,
        micToken: s.micToken + 1,
        micError: e.error ?? null,
        rec: null,
        notice: s.rec ? 'Recording discarded: the mic was stopped.' : s.notice,
      };

    case 'target/set': {
      if (sameTarget(s.target, e.target) || (s.target === null && e.target === null)) return s;
      const discarded = s.rec !== null && !sameTarget(s.rec, e.target);
      return {
        ...s,
        target: e.target,
        rec: discarded ? null : s.rec,
        saved: null,
        notice: discarded ? 'Recording discarded: another note was selected.' : null,
      };
    }

    case 'onset':
      if (!canRecord(s)) return s;
      return { ...s, rec: s.target, saved: null, justRecorded: null, notice: null };

    case 'rec/done': {
      // Only accept a take for the recording that is actually in progress.
      if (!s.rec || !sameTarget(s.rec, e.take)) return s;
      const id = s.takeSeq + 1;
      return {
        ...s,
        rec: null,
        takeSeq: id,
        take: {
          id,
          sessionId: e.take.sessionId,
          midi: e.take.midi,
          blob: e.take.blob,
          trial: e.take.trial,
          redone: e.take.redone,
          attempt: 1,
          status: 'uploading',
          error: null,
        },
      };
    }

    case 'rec/cancel':
      return s.rec ? { ...s, rec: null } : s;

    case 'rec/error':
      return { ...s, rec: null, notice: e.message };

    case 'upload/ok': {
      if (!s.take || s.take.id !== e.takeId || s.take.attempt !== e.attempt || s.take.status !== 'uploading') return s;
      const saved = { sessionId: s.take.sessionId, midi: s.take.midi };
      const savedTakes = [...s.savedTakes.filter((t) => !sameTarget(t, saved)), saved];
      return { ...s, take: null, saved, justRecorded: saved, savedTakes, notice: null };
    }

    case 'upload/fail':
      if (!s.take || s.take.id !== e.takeId || s.take.attempt !== e.attempt || s.take.status !== 'uploading') return s;
      return { ...s, take: { ...s.take, status: 'failed', error: e.error } };

    case 'upload/retry':
      if (!s.take || s.take.status !== 'failed') return s;
      return { ...s, take: { ...s.take, status: 'uploading', attempt: s.take.attempt + 1, error: null } };

    case 'take/discard':
      if (!s.take || s.take.status !== 'failed') return s;
      return { ...s, take: null };
  }
}

/**
 * Auto-advance rule: move to the next key only if auto-advance is on, the user
 * is still on the note that was just saved, and there is a next key (shared/firstKeys). Returns
 * the midi to select, or null to stay where we are (including on the last key,
 * where the machine is simply ready to record again).
 */
export function nextMidiAfterSave(args: {
  saved: Target;
  selected: Target | null;
  autoAdvance: boolean;
  keyMax: number;
  /** The key that comes after the saved one; null for none. */
  after: number | null;
}): number | null {
  const { saved, selected, autoAdvance, keyMax, after } = args;
  if (!autoAdvance || !sameTarget(saved, selected)) return null;
  return after !== null && after <= keyMax ? after : null;
}

// ── Tiny synchronous store around the reducer ─────────────────────────────────
// Event handlers need the CURRENT state (not a render snapshot) to guard
// against out-of-order async results, so the reducer is wrapped in a store
// with a synchronous dispatch.

export interface RecStore {
  getState(): RecState;
  dispatch(e: RecEvent): RecState;
  subscribe(fn: () => void): () => void;
}

export function createRecStore(initial: RecState = initialRecState): RecStore {
  let state = initial;
  const listeners = new Set<() => void>();
  return {
    getState: () => state,
    dispatch(e) {
      const next = recReducer(state, e);
      if (next !== state) {
        state = next;
        listeners.forEach((l) => l());
      }
      return state;
    },
    subscribe(fn) {
      listeners.add(fn);
      return () => { listeners.delete(fn); };
    },
  };
}
