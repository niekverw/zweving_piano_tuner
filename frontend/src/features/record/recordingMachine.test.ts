import { describe, it, expect } from 'vitest';
import {
  initialRecState, recReducer, phaseOf, canRecord, nextMidiAfterSave, 
  type RecEvent, type RecState,
} from './recordingMachine';
import { micError } from '../../audio/mic';

const T60 = { sessionId: 1, midi: 60 };
const T61 = { sessionId: 1, midi: 61 };
const blob = new Blob(['x']);

function run(events: RecEvent[], from: RecState = initialRecState): RecState {
  return events.reduce(recReducer, from);
}
const ready = (target = T60): RecState =>
  run([{ type: 'mic/open' }, { type: 'mic/ready', token: 1 }, { type: 'target/set', target }]);
const recording = (): RecState => run([{ type: 'onset' }], ready());
const uploading = (): RecState => run([{ type: 'rec/done', take: { ...T60, blob, trial: false, redone: false } }], recording());

describe('recording state machine', () => {
  it('walks idle -> opening -> listening -> recording -> uploading -> saved', () => {
    let s = initialRecState;
    expect(phaseOf(s)).toBe('idle');
    s = run([{ type: 'mic/open' }], s);
    expect(phaseOf(s)).toBe('opening');
    s = run([{ type: 'mic/ready', token: 1 }, { type: 'target/set', target: T60 }], s);
    expect(phaseOf(s)).toBe('listening');
    s = run([{ type: 'onset' }], s);
    expect(phaseOf(s)).toBe('recording');
    s = run([{ type: 'rec/done', take: { ...T60, blob, trial: false, redone: false } }], s);
    expect(phaseOf(s)).toBe('uploading');
    s = run([{ type: 'upload/ok', takeId: 1, attempt: 1 }], s);
    expect(phaseOf(s)).toBe('saved');
  });

  it('is ready to record again after saving, with the same key selected', () => {
    const s = run([{ type: 'upload/ok', takeId: 1, attempt: 1 }], uploading());
    expect(canRecord(s)).toBe(true);
    expect(run([{ type: 'onset' }], s).rec).toEqual(T60);
  });

  it('ignores onsets until the mic is ready and a key is selected', () => {
    expect(canRecord(run([{ type: 'mic/open' }, { type: 'target/set', target: T60 }]))).toBe(false);
    expect(canRecord(run([{ type: 'mic/open' }, { type: 'mic/ready', token: 1 }]))).toBe(false);
  });

  it('ignores a take while uploading or failed (no second recording over it)', () => {
    expect(canRecord(uploading())).toBe(false);
  });

  describe('take identity', () => {
    it('carries the note it was recorded for, even if the selection changes afterwards', () => {
      const s = run([{ type: 'target/set', target: T61 }], uploading());
      expect(s.take).toMatchObject({ sessionId: 1, midi: 60, status: 'uploading' });
    });

    it('discards an in-progress recording when another key is selected', () => {
      const s = run([{ type: 'target/set', target: T61 }], recording());
      expect(s.rec).toBeNull();
      expect(s.notice).toMatch(/discarded/i);
      expect(phaseOf(s)).toBe('listening');
    });

    it('rejects a finished take that does not match the recording in progress', () => {
      const s = run([{ type: 'rec/done', take: { ...T61, blob, trial: false, redone: false } }], recording());
      expect(s.take).toBeNull();
      expect(phaseOf(s)).toBe('recording');
    });

    it('rejects a finished take after the recording was cancelled', () => {
      const s = run([{ type: 'rec/cancel' }, { type: 'rec/done', take: { ...T60, blob, trial: false, redone: false } }], recording());
      expect(s.take).toBeNull();
    });
  });

  describe('upload results', () => {
    it('keeps the take on failure and allows retry or discard', () => {
      const failed = run([{ type: 'upload/fail', takeId: 1, attempt: 1, error: 'boom' }], uploading());
      expect(phaseOf(failed)).toBe('failed');
      expect(failed.take?.error).toBe('boom');
      expect(failed.take?.blob).toBe(blob);

      const retried = run([{ type: 'upload/retry' }], failed);
      expect(phaseOf(retried)).toBe('uploading');
      expect(retried.take?.attempt).toBe(2);

      const discarded = run([{ type: 'take/discard' }], failed);
      expect(discarded.take).toBeNull();
      expect(phaseOf(discarded)).toBe('listening');
    });

    it('ignores results of an earlier attempt (out of order)', () => {
      const failed = run([{ type: 'upload/fail', takeId: 1, attempt: 1, error: 'boom' }], uploading());
      const retried = run([{ type: 'upload/retry' }], failed);
      // the first attempt's late success must not mark attempt 2 as saved
      expect(run([{ type: 'upload/ok', takeId: 1, attempt: 1 }], retried)).toBe(retried);
      expect(phaseOf(run([{ type: 'upload/ok', takeId: 1, attempt: 2 }], retried))).toBe('saved');
    });

    it('ignores results for a take that no longer exists', () => {
      const s = ready();
      expect(run([{ type: 'upload/ok', takeId: 7, attempt: 1 }], s)).toBe(s);
      expect(run([{ type: 'upload/fail', takeId: 7, attempt: 1, error: 'x' }], s)).toBe(s);
    });

    it('cannot retry or discard a take that is still uploading', () => {
      const s = uploading();
      expect(run([{ type: 'upload/retry' }], s)).toBe(s);
      expect(run([{ type: 'take/discard' }], s)).toBe(s);
    });
  });

  describe('microphone', () => {
    it('ignores a late mic result after the mic was closed or re-requested', () => {
      const opened = run([{ type: 'mic/open' }]);
      const closed = run([{ type: 'mic/close' }], opened);
      expect(run([{ type: 'mic/ready', token: 1 }], closed)).toBe(closed);
      expect(run([{ type: 'mic/failed', token: 1, error: micError('blocked') }], closed)).toBe(closed);
      expect(phaseOf(closed)).toBe('idle');
    });

    it('records a failure as micError and allows trying again', () => {
      const failed = run([{ type: 'mic/open' }, { type: 'mic/failed', token: 1, error: micError('blocked') }]);
      expect(phaseOf(failed)).toBe('micError');
      expect(failed.micError?.kind).toBe('blocked');
      expect(phaseOf(run([{ type: 'mic/open' }], failed))).toBe('opening');
    });

    it('discards a recording when the mic is closed', () => {
      const s = run([{ type: 'mic/close' }], recording());
      expect(s.rec).toBeNull();
      expect(phaseOf(s)).toBe('idle');
    });
  });
});

describe('nextMidiAfterSave', () => {
  const base = { saved: T60, selected: T60, autoAdvance: true, keyMax: 72, after: 61 };
  it('advances when the saved note is still selected', () => {
    expect(nextMidiAfterSave(base)).toBe(61);
  });
  it('stays when auto-advance is off', () => {
    expect(nextMidiAfterSave({ ...base, autoAdvance: false })).toBeNull();
  });
  it('stays when the user selected another key meanwhile', () => {
    expect(nextMidiAfterSave({ ...base, selected: T61 })).toBeNull();
    expect(nextMidiAfterSave({ ...base, selected: null })).toBeNull();
  });
  it('stays when the user switched piano meanwhile', () => {
    expect(nextMidiAfterSave({ ...base, selected: { sessionId: 2, midi: 60 } })).toBeNull();
  });
  it('stays on the last key, and where there is none to go to', () => {
    expect(nextMidiAfterSave({ ...base, keyMax: 60 })).toBeNull();
    expect(nextMidiAfterSave({ ...base, after: null })).toBeNull();
  });
});
