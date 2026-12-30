import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import type { KeyStatus, NoteMap } from '../types';
import { firstKeys, keyAfter, markedKeys, NEEDED } from './firstKeys';

const ALL = { key_min: 21, key_max: 108, mine: true };
const MARKED = [24, 29, 36, 41, 48, 53, 60, 65, 72, 77, 84, 89];
const A1 = 33, A2 = 45, A3 = 57, A4 = 69;
/** These keys recorded; `bad` are doubtful. */
const notes = (keys: number[], bad: number[] = []): NoteMap<KeyStatus> => Object.fromEntries(keys.map((m) => [m, bad.includes(m) ? 'suspect' as const : 'done' as const]));
const after = (statuses: NoteMap<KeyStatus>, over: Partial<Parameters<typeof firstKeys>[0]> = {}) => firstKeys({ piano: ALL, statuses, results: null, hasCurve: false, ...over });

describe('the keys to record first', () => {
  it('are every C and F from C1 to F6, or the twelve lowest that the piano has', () => {
    expect(markedKeys(ALL)).toEqual(MARKED);
    expect(markedKeys({ key_min: 28, key_max: 100 })).toEqual([...MARKED.slice(1), 96]);
    expect(markedKeys({ key_min: 36, key_max: 84 })).toEqual([36, 41, 48, 53, 60, 65, 72, 77, 84]);
  });

  it('are not marked with a curve, on another\'s piano, or for who has an order of their own', () => {
    expect(after({}, { hasCurve: true })).toBeNull();
    expect(after({}, { piano: { ...ALL, mine: false } })).toBeNull();
    expect(after(notes([21]))?.left).toEqual(MARKED);
    expect(after(notes([21, 22, 23, 24]))).toBeNull();
    // With all of them recorded there is a curve to make, whatever else was.
    expect(after(notes([...MARKED, 21, 22, 23, 25, 26, 27, 28, 30, 31, 32, 34, 35, 37, 38, 39]))).toMatchObject({ ready: true, left: [] });
  });

  it('need what the engine needs', () => {
    const { modelled_b } = JSON.parse(readFileSync('src/features/research/curve/curveSettings.json', 'utf8'));
    expect(NEEDED).toEqual({ notes: modelled_b.min_notes, bass: modelled_b.min_bass_notes });
  });
});

describe('recording all keys instead', () => {
  const all = (statuses: NoteMap<KeyStatus>) => after(statuses, { all: true });
  it('marks nothing and goes up key by key; the curve comes once the marked keys are recorded too', () => {
    expect(all({})).toMatchObject({ all: true, keys: [], left: [], ready: false });
    expect(keyAfter({ midi: 24, redone: false, trial: false }, all(notes([24])), ALL, notes([24]))).toBe(25);
    expect(all(notes(MARKED.slice(1)))?.ready).toBe(false);
    expect(all(notes([...MARKED, 21, 22, 23, 25]))).toMatchObject({ ready: true, left: [] });
  });
  it('asks for no extra key', () => {
    expect(all(notes(MARKED, MARKED))).toMatchObject({ extra: null, left: [], tooFew: true });
  });
});

describe('extra keys', () => {
  it('none while there are enough usable notes, or while one is still being measured', () => {
    expect(after(notes(MARKED, [24, 29, 36, 84]))).toMatchObject({ ready: true, extra: null });
    expect(after({ ...notes(MARKED, MARKED.slice(0, 6)), 89: 'analyzing' })).toMatchObject({ ready: false, extra: null, left: [] });
    // Another key that is being measured can't take the curve away, but it can make an extra key unnecessary.
    expect(after({ ...notes(MARKED), 21: 'analyzing' })).toMatchObject({ ready: true });
    expect(after({ ...notes(MARKED, MARKED.slice(0, 6)), 21: 'analyzing' })).toMatchObject({ ready: false, extra: null });
    // Measured, but the measurement hasn't arrived here yet.
    expect(after(notes(MARKED), { results: {} })).toMatchObject({ ready: false, extra: null });
  });

  it('come one at a time until there are eight usable notes', () => {
    const bad = [29, 41, 53, 77, 89];
    let statuses = notes(MARKED, bad);
    expect(after(statuses)).toMatchObject({ extra: A3, left: [A3], ready: false });
    statuses = { ...statuses, [A3]: 'suspect' };
    expect(after(statuses)).toMatchObject({ extra: A4, keys: [...MARKED, A3, A4] });
    statuses = { ...statuses, [A4]: 'done' };
    expect(after(statuses)).toMatchObject({ extra: null, ready: true, keys: [...MARKED, A3, A4] });
  });

  it('a note without a stiffness doesn\'t count', () => {
    const results = Object.fromEntries(MARKED.map((m) => [m, { B: m > 60 ? null : 1e-4 }]));
    expect(after(notes(MARKED), { results })?.extra).toBe(A3);
  });

  it('only in the bass when just the bass is short; then it says that there are too few', () => {
    const bad = [24, 29, 36, 41];
    expect(after(notes(MARKED, bad))?.extra).toBe(A3);
    expect(after(notes([...MARKED, A3], [...bad, A3]))?.extra).toBe(A2);
    expect(after(notes([...MARKED, A3, A2], [...bad, A3, A2]))?.extra).toBe(A1);
    expect(after(notes([...MARKED, A3, A2, A1], [...bad, A3, A2, A1]))).toMatchObject({ extra: null, tooFew: true });
  });

  it('also when the engine refused what looked like enough', () => {
    expect(after(notes(MARKED), { refused: true })?.extra).toBe(A3);
  });
});

describe('the key after a recording', () => {
  const go = (midi: number, recorded: number[], over: { redone?: boolean; trial?: boolean } = {}, first = after(notes(recorded))) =>
    keyAfter({ midi, redone: false, trial: false, ...over }, first, ALL, notes(recorded));
  const from = (low: number, high: number) => Array.from({ length: high - low + 1 }, (_, i) => low + i);

  it('is the next marked one, then one that was passed over, then none until it is known whether an extra key is needed', () => {
    expect(go(24, [24])).toBe(29);
    expect(go(89, MARKED.filter((m) => m !== 48))).toBe(48);
    expect(go(89, MARKED)).toBeNull();
    // Also when the key below it happens to be recorded.
    expect(go(89, [...MARKED, 88])).toBeNull();
  });
  it('is the next key up for who goes key by key', () => {
    expect(go(24, [23, 24])).toBe(25);
    expect(go(50, [50])).toBe(51);
  });
  it('after a new recording skips the keys that have one, and wraps round to the lowest left', () => {
    expect(go(23, [...MARKED, 21, 22, 23])).toBe(25);
    expect(go(108, [...MARKED, 21, 108], {}, null)).toBe(22);
    expect(go(108, from(21, 108), {}, null)).toBeNull();
  });
  it('is the next key up for who records over existing recordings, until the top', () => {
    expect(go(60, from(21, 108), { redone: true }, null)).toBe(61);
    expect(go(108, from(22, 108), { redone: true }, null)).toBe(21);
    expect(go(108, from(21, 108), { redone: true }, null)).toBeNull();
  });
  it('is the next key up on somebody else\'s piano, where nothing is recorded over', () => {
    expect(go(60, [60, 61], { trial: true }, null)).toBe(61);
  });
});
