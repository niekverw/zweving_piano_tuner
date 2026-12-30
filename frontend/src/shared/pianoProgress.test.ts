import { stepStatuses } from './pianoSummary';
import { describe, it, expect } from 'vitest';
import { progressFromStatuses, progressFromCounts, pianoNext, describeProgress } from './pianoProgress';
import { firstKeys, markedKeys } from './firstKeys';
import type { Session } from '../types';
import { session } from '../test/factories';

const piano = (extra: Partial<Session> = {}): Session => session({ id: 7, name: 'Demo', ...extra });

describe('progressFromStatuses', () => {
  it('counts passed, doubtful and analysing notes inside the range only', () => {
    const p = progressFromStatuses(piano(), { 60: 'done', 61: 'done', 62: 'suspect', 40: 'suspect', 63: 'analyzing', 5: 'done' });
    expect(p).toMatchObject({ total: 88, recorded: 5, passed: 2, doubtful: 2, analysing: 1, firstDoubtful: 40 });
  });
});

const mine = { id: 7, mine: true, key_min: 21, key_max: 108 };
const theirs = { id: 7, mine: false, key_min: 21, key_max: 108 };
const keys = (over: Record<number, 'done' | 'suspect' | 'analyzing'> = {}, from = 21, to = 108) =>
  ({ ...Object.fromEntries(Array.from({ length: to - from + 1 }, (_, i) => [from + i, 'done' as const])), ...over });
const of = (statuses: Record<number, 'done' | 'suspect' | 'analyzing'>, results = {}) => progressFromStatuses(piano(), statuses, results);
const labels = (next: ReturnType<typeof pianoNext>) => next.actions.map((a) => a.label);

describe('pianoNext without a curve', () => {
  const next = (p: Parameters<typeof pianoNext>[1], who = mine) => pianoNext(who, p, false, 0);
  it('records every key, then compares, with a line that says the same', () => {
    for (const p of [null, of({})]) {
      expect(next(p)).toEqual({ actions: [{ label: 'Start recording', to: '/pianos/7/record' }], line: 'Next: record your first note' });
    }
    expect(next(of({ 60: 'done' }))).toMatchObject({ actions: [{ label: 'Continue recording' }], line: 'Next: record 87 more notes' });
    expect(next(of({ 60: 'done', 59: 'suspect', 70: 'suspect' }))).toEqual({
      actions: [{ label: 'Record 2 notes again', to: '/pianos/7/record?note=59' }], line: 'Next: record 2 keys again',
    });
    expect(next(of({ 60: 'analyzing' })).line).toBe('Analyzing 1 note');
    // Every key has a take: red and gray keys do not stand in the way of the curves.
    for (const p of [of(keys()), of(keys({ 30: 'suspect' })), of(keys({ 30: 'suspect' }), { 30: { f0_hz: null } })]) {
      expect(next(p)).toEqual({ actions: [{ label: 'Analyze curves', to: '/pianos/7/analysis' }], line: 'Next: analyze curves' });
    }
  });
  it('asks for the marked keys first, doubtful ones or not, and then goes to the curves', () => {
    const marked = (statuses: Parameters<typeof of>[0]) => pianoNext(mine, of(statuses), false, 0, firstKeys({ piano: mine, statuses, results: null, hasCurve: false }));
    const all = Object.fromEntries(markedKeys(mine).map((m) => [m, 'done' as const]));
    expect(marked({})).toEqual({ actions: [{ label: 'Start recording', to: '/pianos/7/record' }], line: 'Next: record 12 marked keys' });
    expect(marked({ 24: 'suspect' })).toEqual({ actions: [{ label: 'Continue recording', to: '/pianos/7/record' }], line: 'Next: record 11 more marked keys' });
    expect(marked(all)).toEqual({ actions: [{ label: 'Analyze curves', to: '/pianos/7/analysis' }], line: 'Next: analyze curves' });
  });
  it("on somebody else's piano says that nothing is saved", () => {
    expect(next(of({ 60: 'suspect' }), theirs)).toMatchObject({ actions: [{ label: 'Try this piano' }], line: 'Try anything: nothing is saved' });
    expect(labels(next(of(keys()), theirs))).toEqual(['Analyze curves']);
  });
});

describe('pianoNext with a curve', () => {
  it('always tunes first, whatever is red, gray or missing, and asks for nothing in the line', () => {
    const red = pianoNext(mine, of({ 60: 'done', 59: 'suspect' }), true, 0);
    expect(labels(red)).toEqual(['Start tuning', 'Record 1 note again']);
    expect(red.actions[0].to).toBe('/pianos/7/tune');
    expect(red.line).toBeNull();
    expect(labels(pianoNext(mine, of({ 60: 'done' }), true, 3))).toEqual(['Continue tuning', 'Continue recording']);
    expect(labels(pianoNext(mine, of(keys({ 30: 'suspect' }), { 30: { f0_hz: null } }), true, undefined))).toEqual(['Continue tuning', 'Analyze curves']);
    expect(pianoNext(theirs, of(keys({ 30: 'suspect' })), true, 0)).toMatchObject({
      actions: [{ label: 'Try tuning' }, { label: 'Analyze curves' }], line: 'Try anything: nothing is saved',
    });
  });
});

describe('describeProgress', () => {
  it('says what is known and nothing more', () => {
    expect(describeProgress(null)).toBe('Progress unknown');
    expect(describeProgress(progressFromStatuses(piano(), {}))).toBe('No notes recorded yet');
    expect(describeProgress(progressFromStatuses(piano(), { 60: 'done', 61: 'suspect', 62: 'analyzing' }))).toBe('1 recording OK · 1 doubtful · 1 analyzing');
  });

  it('falls back to the plain counts and says they are only recordings', () => {
    const p = progressFromCounts(piano({ recorded_count: 10, suspect_count: 2 }));
    expect(describeProgress(p)).toBe('10 recorded');
    expect(pianoNext(mine, p, false, 0)).toMatchObject({ actions: [{ label: 'Record notes again' }], line: 'Checking the notes…' });
    expect(progressFromCounts(piano())).toBeNull();
  });
});

describe('not measured notes', () => {
  const st = { 60: 'done', 61: 'suspect', 62: 'suspect' } as const;
  it('are counted apart from doubtful ones, as on the keyboard', () => {
    const p = progressFromStatuses(piano(), st, { 61: { f0_hz: null }, 62: { f0_hz: 261 } });
    expect(p).toMatchObject({ passed: 1, doubtful: 1, notMeasured: 1, firstDoubtful: 62 });
    expect(describeProgress(p)).toBe('1 recording OK · 1 doubtful · 1 not measured');
  });
  it('count as doubtful when no analysis results are known', () => {
    expect(progressFromStatuses(piano(), st)).toMatchObject({ doubtful: 2, notMeasured: 0 });
  });
});

describe('one count for card, header and keyboard', () => {
  it('splits the server\'s suspect notes into doubtful and not measured the same way everywhere', () => {
    const statuses = { 60: 'done', 61: 'suspect', 62: 'suspect', 63: 'suspect' } as const;
    const results = { 61: { f0_hz: 100 }, 62: { f0_hz: null }, 63: { f0_hz: null } };
    const p = progressFromStatuses(piano(), statuses, results);
    expect(p).toMatchObject({ passed: 1, doubtful: 1, notMeasured: 2 });
    expect(describeProgress(p)).toBe('1 recording OK · 1 doubtful · 2 not measured');
    expect(stepStatuses({ piano: piano(), keyStatuses: statuses, results, runs: [], resultsLoaded: true, runsLoaded: true, offered: [] }).record)
      .toBe(`${p.recorded} of ${p.total}`);
    expect(labels(pianoNext(mine, p, false, 0))).toEqual(['Record 1 note again']);
  });
});

describe('while the pitches are still loading', () => {
  it('claims no split between doubtful and not measured, in the count, the next step or the review button', () => {
    const statuses = { 60: 'done', 61: 'suspect', 62: 'suspect' } as const;
    const p = progressFromStatuses(piano(), statuses, {}, false);
    expect(p.approximate).toBe(true);
    expect(describeProgress(p)).toBe('3 recorded');
    expect(pianoNext(mine, p, false, 0)).toMatchObject({ actions: [{ label: 'Record notes again' }], line: 'Checking the notes…' });
  });
});
