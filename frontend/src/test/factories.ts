import type { NoteAccount, Session, TuningRun } from '../types';

/** A piano as the server sends it, with 88 keys and nothing recorded; give only what a test cares about. */
export function session(over: Partial<Session> = {}): Session {
  const id = over.id ?? 1;
  return {
    id, name: `Piano ${id}`, piano_make: null, piano_model: null, key_min: 21, key_max: 108, mic_notes: null, a4_hz: 440,
    mine: true, private: false, created_at: '2026-01-01T00:00:00', ...over,
  };
}

/** A method run, finished unless said otherwise. Only a finished run has deviations: give your own where they matter. */
export function tuningRun(over: Partial<TuningRun> = {}): TuningRun {
  const status = over.status ?? 'done';
  return {
    id: 1, session_id: 1, algorithm: 'entropy', status, created_at: '2026-01-01T10:00:00', error_message: null,
    deviations_json: status === 'done' ? { '60': 0 } : null, notes: {}, ...over,
  };
}

/** A measured note with nothing to say about it. */
export function noteAccount(over: Partial<NoteAccount> = {}): NoteAccount {
  return {
    status: 'used', has_deviation: true, reasons: [], doubtful: null, low_confidence: false, at_limit: false,
    B: null, model_B: null, b_resid_ln: null, b_anomaly: null, ...over,
  };
}
