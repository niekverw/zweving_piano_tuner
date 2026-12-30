import { describe, it, expect } from 'vitest';
import { compareData, pianoOff, pianoOffAboutText, pianoOffText, stringBreak, type CompareDataInput } from './compareData';
import { recommendedId, REFERENCE_ID } from '../../methods';
import { useMethodCatalogue } from '../../methods';
import { doneRunFor } from '../../methods/runs';
import { profilesFixture } from '../../test/fixtures';
import { presetsFor, stretchPresets } from '../../shared/profiles';
import type { TuningRun } from '../../types';
import { tuningRun } from '../../test/factories';

const fit = recommendedId() as string;
const run = (id: number, algorithm: string, profile = 'default'): TuningRun => tuningRun({
  id, algorithm, profile, created_at: `2026-01-01T10:00:0${id}`, deviations_json: { '60': id }, out_of_date: false,
});
const input = (pool: TuningRun[], over: Partial<CompareDataInput> = {}): CompareDataInput => ({
  pool,
  stretch: {
    methodId: fit, all: stretchPresets(profilesFixture), presets: presetsFor(stretchPresets(profilesFixture), false), preferred: { [fit]: 'default' }, defaultProfile: 'default',
    runOf: (runs, name) => doneRunFor(runs, fit, name),
  },
  stored: undefined, compareStretches: false, ...over,
});

describe('compareData', () => {
  it('a method that is not offered has no curve, and the reference curve can always be chosen', () => {
    const hidden = 'cri';
    const before = useMethodCatalogue.getState().entries;
    useMethodCatalogue.setState({ entries: before.map((m) => (m.id === hidden ? { ...m, offered: false } : m)) });
    const d = compareData(input([run(1, hidden)]));
    useMethodCatalogue.setState({ entries: before });
    expect(d.drawn[hidden]).toBeUndefined();
    expect(d.availableIds).toEqual([REFERENCE_ID]);
  });

  it('draws the other stretches only when asked and the fit is drawn', () => {
    const pool = [run(1, fit), run(2, fit, 'wide'), run(3, 'railsback_pfd')];
    const variants = (over: Partial<CompareDataInput>) => compareData(input(pool, over)).series.filter((s) => s.variant).map((s) => s.variant);
    expect(variants({})).toEqual([]);
    expect(variants({ compareStretches: true })).toEqual(['Wide']);
    expect(variants({ compareStretches: true, stored: ['railsback_pfd'] })).toEqual([]);
  });

});

describe('stringBreak', () => {
  /** B of the keys `from`..`to`: a gentle slope, times each factor from its key upward. */
  const notes = (steps: Record<number, number> = {}, from = 30, to = 75) => Object.fromEntries(Array.from({ length: to - from + 1 }, (_, i) => {
    const m = from + i;
    const factor = Object.entries(steps).reduce((f, [key, by]) => (m >= Number(key) ? f * by : f), 1);
    return [m, { B: 1e-4 * Math.exp(0.03 * (m - 30)) * factor }];
  }));

  it('is where B clearly jumps, and nothing when that is not sure', () => {
    expect(stringBreak(notes({ 53: 2.4 }))).toEqual({ lo: 52, hi: 53 });
    // Two jumps alike; too few notes; a slope with a small step, as on the CP70.
    expect(stringBreak(notes({ 44: 2.4, 60: 2.4 }))).toBeNull();
    expect(stringBreak(notes({ 53: 2.4 }, 50, 56))).toBeNull();
    expect(stringBreak(notes({ 65: 1.27 }))).toBeNull();
  });
});

describe('pianoOff', () => {
  /** A dot on each of `count` notes from C3, `value` cents from the curve (which is flat at 1). */
  const dots = (value: (i: number) => number, count = 20, kind: 'measured' | 'estimated' | 'doubtful' = 'measured') =>
    Array.from({ length: count }, (_, i) => ({ note: 48 + i, value: 1 + value(i), kind }));
  const curve = Object.fromEntries(Array.from({ length: 88 }, (_, i) => [21 + i, 1]));
  const said = (d: ReturnType<typeof dots>) => { const off = pianoOff(d, curve); return off?.clear ? pianoOffText(off, true) : null; };
  const about = (cents: number, a4 = 440) => { const off = pianoOff(dots(() => cents), curve, a4); return off && !off.clear ? pianoOffAboutText(off) : null; };

  it('says how low or high the piano was, with advice from 25 cents low', () => {
    expect(said(dots(() => -19.5))).toBe('This piano was about 20 cents too low (A4 at about 435 Hz).');
    expect(said(dots(() => 20))).toBe('This piano was about 20 cents too high (A4 at about 445 Hz).');
    expect(said(dots(() => -45))).toMatch(/^This piano was about 45 cents too low .*can break strings.*Edit piano/);
    // The dots of a piano set to another pitch count from it, and the A4 named is the one it stood at.
    expect(pianoOff(dots(() => -20), curve, 435)).toEqual({ cents: -20, hz: 430, clear: true });
    expect(said(dots(() => 45))).not.toMatch(/break/);
  });

  it('keeps a smaller amount for the (i), in whole cents', () => {
    expect(said(dots(() => -9.9))).toBeNull();
    expect(about(-9.9)).toBe('The piano as a whole was about 10 cents too low when it was recorded (A4 at about 437 Hz).');
    expect(about(4.2)).toBe('The piano as a whole was about 4 cents too high when it was recorded (A4 at about 441 Hz).');
    // The Hz is left out when it rounds to the piano's own pitch.
    expect(about(1)).toBe('The piano as a whole was about 1 cent too high when it was recorded.');
    expect(about(-1.6, 435)).toBe('The piano as a whole was about 2 cents too low when it was recorded.');
    expect(about(0.4)).toBeNull();
    expect(about(20)).toBeNull();
  });

  it('says nothing when that is not clear', () => {
    expect(pianoOff(dots(() => -4, 11), curve)).toBeNull();
    expect(said(dots(() => -20, 11))).toBeNull();
    expect(said(dots((i) => (i % 2 ? -10 : -30)))).toBeNull();
    // Estimated and doubtful notes, and notes outside C3 to C6, don't count.
    expect(said([...dots(() => -20, 11), ...dots(() => -20, 5, 'estimated'), ...dots(() => -20, 5, 'doubtful'), { note: 30, value: -20, kind: 'measured' as const }])).toBeNull();
  });
});
