import { describe, expect, it } from 'vitest';
import type { AnalysisResult } from '../../types';
import { againstNeighbors, differenceWords, differsWords, levelWords, overtones, strength, type NoteOvertones } from './overtones';

const note = (partials_amplitude: number[] | null, f0_estimated = false) => ({ partials_amplitude, f0_estimated }) as AnalysisResult;
const levels = (r: AnalysisResult) => overtones({ 60: r }, {})[0].levels.slice(0, 5).map((l) => (l === null ? null : Math.round(l)));

it('gives each overtone in dB below the strongest of its own note; what has no sound to look at is not measured', () => {
  expect(levels(note([0.5, 1, 0.1, 0]))).toEqual([6, 0, 20, null, null]);
  // Weak is not the same as not measured.
  expect(levels(note([1, 0.001]))).toEqual([0, 60, null, null, null]);
  // The strongest can lie above the ones that are drawn.
  expect(overtones({ 21: note([...Array<number>(14).fill(0.1), 1]) }, {})[0]).toMatchObject({ strongest: 15, levels: Array(12).fill(20) });
});

it('with an estimated pitch, an overtone that was hardly found is not measured: its place was assumed', () => {
  expect(levels(note([1, 0.1, 0.001], true))).toEqual([0, 20, null, null, null]);
});

it('leaves out a note without overtones, and marks a doubtful one', () => {
  expect(overtones({ 60: note(null), 61: note([]), 62: note([0, 0]), 63: note([1]) }, { 63: 'doubtful' })).toMatchObject([{ note: 63, doubtful: true }]);
});

it('everything from 40 dB weaker looks and reads the same', () => {
  expect([0, 20, 40, 75].map(strength)).toEqual([1, 0.5, 0, 0]);
  expect([null, 0, 12.4, 75].map(levelWords)).toEqual(['not measured', 'the strongest', '12 dB weaker', '40 dB or more weaker']);
});

describe('against the neighbors', () => {
  const TONE = [0, 5, 10, 15, 20, 25];
  /** Keys 60 to 70 with the same tone, except the ones given. */
  const keys = (other: Record<number, Partial<NoteOvertones>> = {}): NoteOvertones[] =>
    Array.from({ length: 11 }, (_, i) => ({ note: 60 + i, levels: TONE, strongest: 1, doubtful: false, ...other[60 + i] }));
  const of = (note: number, all: NoteOvertones[]) => againstNeighbors(all).find((n) => n.note === note)!;
  const by = (note: number, all: NoteOvertones[]) => of(note, all).differences.map((d) => d && d.by);

  it('finds the one overtone that is stronger, not all the others weaker because they count from it', () => {
    expect(by(65, keys({ 65: { levels: [0, 17, 22, 27, 32, 37] } }))).toEqual([12, 0, 0, 0, 0, 0]);
    expect(by(65, keys({ 65: { levels: [0, 5, 10, 24, 20, 25] } }))).toEqual([0, 0, 0, -9, 0, 0]);
  });

  it('gives no answer at the ends of the keyboard or with too few neighbors, and leaves doubtful ones out', () => {
    expect([60, 61, 69, 70].flatMap((n) => by(n, keys()))).toEqual(Array(24).fill(null));
    expect(by(62, keys())).toEqual([0, 0, 0, 0, 0, 0]);
    const odd = { levels: [0, 5, 10, 35, 20, 25], doubtful: true };
    expect(by(65, keys({ 61: odd, 62: odd, 66: odd, 67: odd }))).toEqual([0, 0, 0, 0, 0, 0]);
    expect(by(65, keys({ 61: odd, 62: odd, 63: odd }))).toEqual(Array(6).fill(null));
    // Too few overtones to put two notes on one height.
    expect(by(65, keys({ 65: { levels: [0, 5, 10, 15, null, null] } }))).toEqual(Array(6).fill(null));
  });

  it('at 40 dB or more: the note is at least that much weaker, and a neighbor does not count', () => {
    expect(of(65, keys({ 65: { levels: [0, 5, 10, 15, 20, 60] } })).differences[5]).toEqual({ by: -15, orMore: true });
    const faint = { levels: [0, 5, 10, 15, 20, 60] };
    expect(by(65, keys({ 61: faint, 62: faint, 63: faint }))).toEqual([0, 0, 0, 0, 0, null]);
    // Weaker as a whole: 40 dB may then be as expected, which says nothing.
    expect(by(65, keys({ 65: { levels: [0, 25, 30, 35, 39, 60] } }))[5]).toBeNull();
  });

  it('sees no odd key where the tone changes for good', () => {
    const next = { levels: [12, 0, 30, 3, 8, 36] };
    const all = keys({ 66: next, 67: next, 68: next, 69: next, 70: next });
    expect([65, 66].flatMap((n) => by(n, all))).toEqual(Array(12).fill(0));
  });

  it('a key stands out when half of its overtones differ, not for a single one', () => {
    const odd = of(65, keys({ 65: { levels: [0, 11, 4, 21, 14, 25] } })), one = of(65, keys({ 65: { levels: [0, 5, 10, 30, 20, 25] } }));
    expect([odd.standsOut, one.standsOut, of(65, keys()).standsOut]).toEqual([true, false, false]);
    expect(differsWords(odd)).toBe('Differs from nearby keys; stronger: 3, 5; weaker: 2, 4');
    expect(differsWords(one)).toBe('Much like nearby keys; weaker: 4');
    expect([null, { by: 0, orMore: false }, { by: 6.2, orMore: false }, { by: -15, orMore: true }].map(differenceWords))
      .toEqual(['not compared', 'the same as nearby keys', '6 dB stronger than nearby keys', '15 dB or more weaker than nearby keys']);
  });
});
