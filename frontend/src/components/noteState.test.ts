import { describe, it, expect } from 'vitest';
import { notMeasuredNotes, noteState } from './noteState';

describe('notMeasuredNotes', () => {
  it('only suspect notes whose analysis has no pitch', () => {
    const set = notMeasuredNotes(
      { 60: 'suspect', 61: 'suspect', 62: 'done', 63: 'suspect', 64: 'suspect' },
      { 60: { f0_hz: null }, 61: { f0_hz: 277 }, 62: { f0_hz: null }, 64: { f0_hz: null } },
    );
    expect([...set].sort()).toEqual([60, 64]);
  });
  it('the keyboard state for such a note is grey, not red', () => {
    expect(noteState({ status: 'suspect', notMeasured: true })).toBe('notMeasured');
    expect(noteState({ status: 'suspect' })).toBe('doubtful');
  });
  it('a suspect note with no analysis result yet stays doubtful', () => {
    expect(notMeasuredNotes({ 60: 'suspect' }, {}).size).toBe(0);
  });
});
