import { describe, expect, it } from 'vitest';
import {
  ASSUMED_LAYOUT, isUnisonStep, layoutProblem, resolveLayout, stringCount, stringsOf, STRING_NAMES,
  type Step, type StringLayout,
} from './strings';

const piano = { key_min: 21, key_max: 108 };
const three: StringLayout = { singlesEnd: 28, pairsEnd: 44 };
/** "R M ." and so on: tune, reference, muted, absent, per column left, centre, right. */
const picture = (s: Step) => STRING_NAMES.map((n) => ({ tune: 'T', reference: 'R', muted: 'm', absent: '.' })[s.roles[n]]).join('');

describe('stringsOf', () => {
  it.each([
    ['one string', 24, [['centre', '.T.', [], null]]],
    ['two strings', 40, [['left', 'T.m', ['right'], null], ['right', 'R.T', [], 'left']]],
    ['three strings', 60, [
      ['centre', 'mTm', ['left', 'right'], null],
      ['left', 'TRm', ['right'], 'centre'],
      ['right', 'mRT', ['left'], 'centre'],
    ]],
  ])('%s: steps, roles and mutes', (_, midi, expected) => {
    const steps = stringsOf(midi as number, three);
    expect(steps.map((s) => [s.string, picture(s), s.instruction.mute, s.instruction.match])).toEqual(expected);
    expect(steps.map((s) => [s.midi, s.index, s.count])).toEqual(steps.map((_, i) => [midi, i, steps.length]));
    expect(steps.map(isUnisonStep)).toEqual(steps.map((_, i) => i > 0));
  });

  it('borders are the highest note of each kind', () => {
    expect([28, 29, 44, 45].map((m) => stringCount(m, three))).toEqual([1, 2, 2, 3]);
  });
});

describe('layouts on real keyboards', () => {
  const small = { key_min: 28, key_max: 100 };
  it.each([
    ['usual', piano, { singlesEnd: 28, pairsEnd: 44 }, [8, 16, 64]],
    ['no pairs', piano, { singlesEnd: 28, pairsEnd: 28 }, [8, 0, 80]],
    ['no three-string notes: single bass, pairs above', piano, { singlesEnd: 40, pairsEnd: 108 }, [20, 68, 0]],
    ['one string throughout', piano, { singlesEnd: 108, pairsEnd: 108 }, [88, 0, 0]],
    ['73 keys', small, { singlesEnd: 33, pairsEnd: 44 }, [6, 11, 56]],
  ])('%s', (_, range, layout, expected) => {
    expect(layoutProblem(layout, range)).toBeNull();
    const counts = [0, 0, 0];
    for (let m = range.key_min; m <= range.key_max; m++) counts[stringCount(m, layout) - 1]++;
    expect(counts).toEqual(expected);
  });

  it.each([
    [{ singlesEnd: 19, pairsEnd: 44 }, 'singlesBelowRange'],
    [{ singlesEnd: 45, pairsEnd: 44 }, 'pairsBelowSingles'],
    [{ singlesEnd: 28, pairsEnd: 109 }, 'pairsAboveRange'],
    [{ singlesEnd: 28.5, pairsEnd: 44 }, 'notWhole'],
  ])('rejects %o', (layout, problem) => {
    expect(layoutProblem(layout, piano)).toBe(problem);
  });
});

describe('resolveLayout', () => {
  it('keeps a stored layout that fits', () => {
    expect(resolveLayout(20, 108, piano)).toEqual({ layout: { singlesEnd: 20, pairsEnd: 108 }, assumed: false });
  });
  it('proposes the assumed borders when nothing is stored', () => {
    expect(resolveLayout(null, null, piano)).toEqual({ layout: ASSUMED_LAYOUT, assumed: true });
  });
  it('fits a proposal or a stale layout to the keys, and says it is assumed', () => {
    expect(resolveLayout(null, null, { key_min: 48, key_max: 72 })).toEqual({ layout: { singlesEnd: 47, pairsEnd: 47 }, assumed: true });
    expect(resolveLayout(28, 108, { key_min: 21, key_max: 96 })).toEqual({ layout: { singlesEnd: 28, pairsEnd: 96 }, assumed: true });
    expect(resolveLayout(50, null, piano)).toEqual({ layout: { singlesEnd: 50, pairsEnd: 50 }, assumed: true });
  });
});
