import { describe, it, expect } from 'vitest';
import { nextKey } from './nextKey';
import type { KeyStatus, NoteMap } from '../../types';

const piano = { key_min: 60, key_max: 67 };
const all = (over: NoteMap<KeyStatus> = {}): NoteMap<KeyStatus> =>
  ({ 60: 'done', 61: 'done', 62: 'done', 63: 'done', 64: 'done', 65: 'done', 66: 'done', 67: 'done', ...over });

describe('nextKey', () => {
  it('takes the next doubtful or not measured note above the current one, wrapping round', () => {
    const statuses = all({ 61: 'suspect', 65: 'suspect' });
    const results = { 65: { f0_hz: null } };
    expect(nextKey(piano, statuses, results, 62)).toEqual({ kind: 'redo', midi: 65 });
    expect(nextKey(piano, statuses, results, 65)).toEqual({ kind: 'redo', midi: 61 });
    expect(nextKey(piano, statuses, results, 67)).toEqual({ kind: 'redo', midi: 61 });
    expect(nextKey(piano, statuses, results, null)).toEqual({ kind: 'redo', midi: 61 });
  });

  it('redo comes before recording; with nothing to redo, the next unrecorded key', () => {
    const rest = all({ 61: 'suspect' });
    delete rest[66];
    expect(nextKey(piano, rest, {}, 62)).toEqual({ kind: 'redo', midi: 61 });
    expect(nextKey(piano, rest, {}, 61)).toEqual({ kind: 'record', midi: 66 });
    // A key that stays red does not send you from one red key to another while keys are unrecorded.
    expect(nextKey(piano, { ...rest, 63: 'suspect' }, {}, 61)).toEqual({ kind: 'record', midi: 66 });
    expect(nextKey(piano, {}, {}, 60)).toEqual({ kind: 'record', midi: 61 });
  });

  it('looks for an unrecorded key from the lowest when asked to', () => {
    expect(nextKey(piano, { 62: 'done', 65: 'done' }, {}, 65, null)).toEqual({ kind: 'record', midi: 60 });
  });

  it('offers nothing when there is no other key to do, and leaves analysing keys alone', () => {
    expect(nextKey(piano, all(), {}, 62)).toBeNull();
    expect(nextKey(piano, all({ 62: 'suspect' }), {}, 62)).toBeNull();
    expect(nextKey(piano, all({ 64: 'analyzing' }), {}, 62)).toBeNull();
  });
});
