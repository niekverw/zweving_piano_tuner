import { describe, it, expect } from 'vitest';
import { presetsFor, stretchPresets } from '../../shared/profiles';
import { tuningRun } from '../../test/factories';
import { profilesFixture } from '../../test/fixtures';
import type { Dot } from './chartMath';
import { againstCurve, answer, checkNotes, noteVerdict, stretchCurves } from './inTune';

/** A smooth stretch over the keys, as the fit makes it: flat in the bass, sharp in the treble. */
const curve = (stretch: number): Record<number, number> => Object.fromEntries(Array.from({ length: 88 }, (_, i) => {
  const from = (21 + i - 69) / 12;
  return [21 + i, stretch * (1.5 * from + 0.6 * from ** 3)];
}));
const curves = [curve(0.7), curve(1.3)];
/** A piano on the curve in the middle, with some notes put off. */
const piano = (off: Record<number, number> = {}, all = 0, from = 21, to = 90): Dot[] => Array.from({ length: to - from + 1 }, (_, i) => {
  const note = from + i;
  return { note, value: curve(1)[note] + all + (off[note] ?? 0), kind: 'measured' };
});
const bad = (dots: Dot[], apart = {}) => checkNotes(dots, curves, apart).filter((c) => c.cause).map((c) => [c.note, c.cause]);

describe('checkNotes', () => {
  it('finds one bad note, up or down, and blames no other', () => {
    for (const note of [40, 60, 84]) for (const off of [12, -12]) {
      const dots = piano({ [note]: off });
      expect(bad(dots)).toEqual([[note, 'around']]);
      expect(Math.sign(checkNotes(dots, curves, {}).find((c) => c.note === note)!.around!)).toBe(Math.sign(off));
    }
  });

  it('gives the same answer at another pitch: A4 at 435 instead of 440', () => {
    const off = { 41: 9, 60: -7, 74: 6 };
    const rounded = (all: number) => checkNotes(piano(off, all), curves, {}).map((c) => ({ ...c, around: c.around!.toFixed(4), cents: c.cents.toFixed(4) }));
    expect(rounded(1200 * Math.log2(435 / 440))).toEqual(rounded(0));
  });

  it('finds nothing on a piano with a smooth stretch between the least and the most', () => {
    expect(bad(piano())).toEqual([]);
    for (const c of curves) expect(bad(piano().map((d) => ({ ...d, value: c[d.note] })))).toEqual([]);
  });

  it('checks no note with fewer than three intervals, none below C2, and none by an uncertain pitch', () => {
    expect(checkNotes(piano({}, 0, 60, 66), curves, {})).toEqual([]);
    expect(checkNotes(piano({ 30: 20 }), curves, {})[0].note).toBe(36);
    const uncertain = piano({ 60: 30 }).map((d): Dot => (d.note === 60 ? { ...d, kind: 'estimated' } : d));
    expect(checkNotes(uncertain, curves, {}).some((c) => c.note === 60)).toBe(false);
    expect(bad(uncertain)).toEqual([]);
  });

  it('counts a note once: its own strings first, the larger of the two as height', () => {
    expect(checkNotes(piano({ 60: 12 }), curves, { 60: 7 }).filter((c) => c.cause)).toMatchObject([{ note: 60, cause: 'strings', strings: 7, cents: expect.closeTo(11.5, 0) }]);
    // Strings that differ are found where nothing else is checked.
    expect(bad(piano(), { 30: 8 })).toEqual([[30, 'strings']]);
  });
});

describe('stretchCurves', () => {
  const all = stretchPresets(profilesFixture);
  const check = (names: string[], old: string[] = []) => {
    const { curves: c, missing } = stretchCurves(all, (name) => (names.includes(name) ? tuningRun({ profile: name, deviations_json: { '60': 1 }, out_of_date: old.includes(name) }) : undefined));
    return [c.length, missing.map((p) => p.name)];
  };
  it('needs the least and the most stretch, either with or without even bass, made with the settings of now', () => {
    const [least, , most] = presetsFor(all, false).map((p) => p.name), even = presetsFor(all, true)[0].name;
    expect(check([least, most])).toEqual([2, []]);
    expect(check([even, most])).toEqual([2, []]);
    expect(check(['default'])).toEqual([1, [least, most]]);
    expect(check([least, most], [most])).toEqual([1, [most]]);
  });
});

it('againstCurve takes off what the whole piano is off, and keeps a slow drift', () => {
  const { dots, offset } = againstCurve(piano({ 84: -6 }, -20), curve(1));
  expect(offset).toBeCloseTo(-20);
  expect(dots.find((d) => d.note === 60)!.value).toBeCloseTo(0);
  expect(dots.find((d) => d.note === 84)!.value).toBeCloseTo(-6);
  const drift = againstCurve(piano().map((d) => ({ ...d, value: d.value + (d.note - 66) / 4 })), curve(1));
  expect(drift.dots.find((d) => d.note === 78)!.value).toBeCloseTo(3);
  expect(againstCurve([], {})).toEqual({ dots: [], offset: 0 });
});

it('the answer says what was found, and what is missing when little was checked', () => {
  const say = (dots: Dot[]) => answer(checkNotes(dots, curves, {}));
  expect(say(piano())).toEqual({ text: 'No out-of-tune notes found', advice: null });
  expect(say(piano({ 60: 12 }))).toEqual({ text: '1 note out of tune', advice: null });
  expect(say(piano({}, 0, 60, 66))).toMatchObject({ text: 'Too few notes to tell', advice: expect.stringContaining('Record more notes') });
});

it('a note that was not checked says why', () => {
  const ok = { passed: true, estimated: false, sentence: null };
  expect(noteVerdict(30, undefined, ok).sentence).toMatch(/below C2/);
  expect(noteVerdict(90, undefined, { ...ok, estimated: true }).sentence).toMatch(/only estimated/);
  expect(noteVerdict(60, undefined, ok).sentence).toMatch(/Fewer than three .* usable recording/);
  expect(noteVerdict(60, undefined, { passed: false, estimated: false, sentence: 'Why.' })).toEqual({ word: 'Not checked', sentence: 'Why.' });
});
