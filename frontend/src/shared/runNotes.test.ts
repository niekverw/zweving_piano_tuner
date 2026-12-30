import { describe, it, expect } from 'vitest';
import type { NoteAccount } from '../types';
import { noteAccount } from '../test/factories';
import { effectiveStatus, isDerived, statusWords, modelBWords, bAssumed } from './runNotes';

const why = 'Only 2 partials of the note were found; at least 4 are needed for a reliable pitch.';
const reason = (code: NoteAccount['reasons'][number]['code'], text: string) => ({ code, text });
const doubt = reason('doubtful_recording', 'doubtful recording');

describe('the words of a note in a run', () => {
  it('a left-out note gives its real reasons, with the quality reasons for doubt, each once', () => {
    const left = (o: Partial<NoteAccount>) => statusWords(noteAccount({ status: 'excluded', has_deviation: false, ...o }), 'cri');
    expect(left({ reasons: [doubt], doubtful: why })).toBe(`Left out: doubtful recording: ${why}`);
    expect(left({ reasons: [reason('no_reference_key', 'none of its reference keys is tuned')] }))
      .toBe('Left out: none of its reference keys is tuned');
    expect(left({})).toBe('Left out');
  });

  it('a doubtful note the method did use carries the doubt as a remark', () => {
    expect(statusWords(noteAccount({ doubtful: why }), 'cri')).toBe(`Uses this note’s own measurement; doubtful recording: ${why}`);
  });

  it('a left-out note that still has a value is a model note for the Zweving curve, worked out from its neighbors for others', () => {
    const info = noteAccount({ status: 'excluded', reasons: [doubt], doubtful: why });
    expect(statusWords(info, 'modelled_b')).toBe(`From the stiffness line of this piano; left out: doubtful recording: ${why}`);
    expect(effectiveStatus(info, 'railsback_best')).toBe('filled');
    expect(effectiveStatus({ ...info, has_deviation: false }, 'modelled_b')).toBe('excluded');
    expect(isDerived(info, 'modelled_b')).toBe(true);
  });

  it('a CRI note calculated with its stored B is not called worked out from others', () => {
    const info = noteAccount({
      status: 'filled',
      reasons: [reason('partials_not_found', 'MAT failed (first two partials not found)'), reason('stored_b_used', 'uses the stiffness measured earlier')],
    });
    expect(statusWords(info, 'cri')).toBe('Uses the stiffness measured earlier; MAT failed (first two partials not found)');
    expect(isDerived(info, 'cri')).toBe(true);
  });

  it('gives B against the stiffness line only where there is one, and knows an assumed B', () => {
    expect(modelBWords(noteAccount({ B: 3.1e-4, model_B: 2.9e-4 }))).toBe('Stiffness (B) measured 0.000310, line 0.000290');
    expect(modelBWords(noteAccount())).toBeNull();
    expect(bAssumed('partial_series_fit+assumed_B+pyin_check')).toBe(true);
    expect(bAssumed('partial_series_fit+pyin_check')).toBe(false);
  });
});
