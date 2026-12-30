import { describe, expect, it } from 'vitest';
import {
  findStep, guideReducer, nextStep, noteOrder, previousStep, progress, resumeStep, stepForNote,
  stepOrder, stringKey, type GuideAction, type GuideState, type Position, type StringKey,
} from './guideOrder';
import type { StringLayout } from './strings';

const piano = { key_min: 21, key_max: 108 };
const layout: StringLayout = { singlesEnd: 28, pairsEnd: 44 };
const steps = stepOrder(piano, layout);
const none = new Set<StringKey>();
const done = (...keys: StringKey[]) => new Set<StringKey>(keys);
const key = (s: Position | null) => (s ? stringKey(s) : null);
const startGuide = (all: typeof steps, finished: ReadonlySet<StringKey>): GuideState | null => {
  const step = findStep(all, null, finished);
  return step && { current: { midi: step.midi, string: step.string }, leftAt: null, trail: [] };
};
const ends = (a: number[]) => [a[0], a[a.length - 1]];

describe('noteOrder', () => {
  it('goes F3 to F4, up to C8, then down to A0', () => {
    const order = noteOrder(piano);
    expect(order.slice(0, 13)).toEqual(Array.from({ length: 13 }, (_, i) => 53 + i));
    expect(order.slice(54, 58)).toEqual([107, 108, 52, 51]);
    expect(order[order.length - 1]).toBe(21);
    expect([...order].sort((a, b) => a - b)).toEqual(Array.from({ length: 88 }, (_, i) => 21 + i));
  });

  it.each([
    ['73 keys', 28, 100, [53, 28]],
    ['wholly above F3 to F4', 70, 80, [70, 80]],
    ['wholly below', 30, 45, [45, 30]],
    ['one key', 40, 40, [40, 40]],
  ])('%s', (_, key_min, key_max, expected) => {
    const order = noteOrder({ key_min, key_max });
    expect(ends(order)).toEqual(expected);
    expect(order).toHaveLength(key_max - key_min + 1);
    expect(new Set(order).size).toBe(order.length);
  });
});

describe('counts', () => {
  it.each([
    ['usual 88', piano, layout, 8 + 16 * 2 + 64 * 3],
    ['73 keys, three strings', { key_min: 28, key_max: 100 }, { singlesEnd: 27, pairsEnd: 27 }, 219],
  ])('%s: total', (_, range, l, total) => {
    expect(progress(stepOrder(range, l), none).total).toBe(total);
  });

  it('counts per note, and ignores finished strings the layout or keyboard no longer has', () => {
    const finished = done('60:centre', '60:left', '24:left', '24:centre', '40:centre', '109:centre');
    const p = progress(steps, finished);
    expect(p.done).toBe(3);
    expect(p.notes.get(60)).toEqual({ done: 2, total: 3 });
    expect(p.notes.get(24)).toEqual({ done: 1, total: 1 });
    expect(p.notes.get(40)).toEqual({ done: 0, total: 2 });
    expect(p.notes.has(109)).toBe(false);
    // The same marks on a layout where 40 has three strings.
    expect(progress(stepOrder(piano, { singlesEnd: 28, pairsEnd: 28 }), finished).done).toBe(4);
  });
});

describe('moving through the order', () => {
  it('resumes at the first step not done', () => {
    expect(key(resumeStep(steps, none))).toBe('53:centre');
    expect(key(resumeStep(steps, done('53:centre', '53:right')))).toBe('53:left');
    expect(resumeStep(steps, done(...steps.map(stringKey)))).toBeNull();
  });

  it('chooses the first string of a note not yet done', () => {
    expect(key(stepForNote(steps, 60, done('60:centre')))).toBe('60:left');
    expect(key(stepForNote(steps, 60, done('60:centre', '60:left', '60:right')))).toBe('60:centre');
    expect(stepForNote(steps, 120, none)).toBeNull();
  });

  it('finds a step for a string or a note that is not there', () => {
    expect(key(findStep(steps, { midi: 40, string: 'centre' }, done('40:left')))).toBe('40:right');
    expect(key(findStep(steps, { midi: 120, string: 'centre' }, done('53:centre')))).toBe('53:left');
  });

  it('next goes through the note, then skips what is done and wraps round', () => {
    expect(key(nextStep(steps, { midi: 53, string: 'centre' }, done('53:left')))).toBe('53:left');
    expect(key(nextStep(steps, { midi: 53, string: 'right' }, done('54:centre')))).toBe('54:left');
    // From the last step (A0) back to those left behind.
    expect(key(nextStep(steps, { midi: 21, string: 'centre' }, done('53:centre')))).toBe('53:left');
    expect(nextStep(steps, { midi: 21, string: 'centre' }, done(...steps.map(stringKey)))).toBeNull();
  });

  it('previous crosses notes and the turn at the top, and stops at the first', () => {
    expect(key(previousStep(steps, { midi: 54, string: 'centre' }))).toBe('53:right');
    expect(key(previousStep(steps, { midi: 52, string: 'centre' }))).toBe('108:right');
    expect(previousStep(steps, { midi: 53, string: 'centre' })).toBeNull();
  });
});

describe('the one position', () => {
  const play = (actions: GuideAction[], finished = none, from: GuideState = startGuide(steps, finished)!) =>
    actions.reduce((s, a) => guideReducer(s, a, steps, finished), from);
  const at = (s: GuideState) => [key(s.current), key(s.leftAt)];

  it('choosing a key remembers where the order was left, and Continue returns there', () => {
    const away = play([{ type: 'next' }, { type: 'chooseNote', midi: 72 }, { type: 'chooseNote', midi: 30 }]);
    expect(at(away)).toEqual(['30:left', '53:left']);
    expect(at(play([{ type: 'continue' }], none, away))).toEqual(['53:left', null]);
  });

  it('Continue goes when the order reaches that note again', () => {
    expect(at(play([{ type: 'chooseNote', midi: 54 }, { type: 'chooseNote', midi: 53 }]))).toEqual(['53:centre', null]);
    const off: GuideState = { current: { midi: 53, string: 'centre' }, leftAt: { midi: 54, string: 'centre' }, trail: [] };
    expect(at(play([{ type: 'next' }, { type: 'next' }], none, off))).toEqual(['53:right', '54:centre']);
    expect(at(play([{ type: 'next' }, { type: 'next' }, { type: 'next' }], none, off))).toEqual(['54:centre', null]);
  });

  it('the string selector does not leave the order', () => {
    expect(at(play([{ type: 'chooseString', string: 'right' }]))).toEqual(['53:right', null]);
  });

  it('Back undoes the last move, then walks the order', () => {
    const skipped = done('54:centre', '54:left', '54:right');
    const s = play([{ type: 'chooseString', string: 'right' }, { type: 'next' }], skipped);
    expect(at(s)).toEqual(['55:centre', null]);
    expect(at(play([{ type: 'back' }], skipped, s))).toEqual(['53:right', null]);
    const jumped = play([{ type: 'chooseNote', midi: 72 }, { type: 'back' }]);
    expect(at(jumped)).toEqual(['53:centre', null]);
    const reload: GuideState = { current: { midi: 54, string: 'centre' }, leftAt: null, trail: [] };
    expect(at(play([{ type: 'back' }], none, reload))).toEqual(['53:right', null]);
  });

  it('does nothing at the edges', () => {
    const start = startGuide(steps, none)!;
    for (const a of [{ type: 'back' }, { type: 'continue' }, { type: 'chooseNote', midi: 53 }, { type: 'chooseNote', midi: 120 }] as GuideAction[]) {
      expect(guideReducer(start, a, steps, none)).toBe(start);
    }
    expect(startGuide([], none)).toBeNull();
  });
});
