import { describe, it, expect } from 'vitest';
import { fitRange, seriesFromRun, drawPlan, fitValues, clipMarks, isolatedNotes, outlierIds, curveAt, trimmedValues, outside, fittedLine, type Dot, farthestOutside, OUTLIER_SPAN_RATIO } from './chartMath';
import type { NoteAccount } from '../../types';
import { noteAccount, tuningRun } from '../../test/factories';

describe('chart math', () => {
  it('the range always includes zero and rounds outward to 5 cents', () => {
    expect(fitRange([])).toEqual({ min: -5, max: 5 });
    expect(fitRange([2, 3])).toEqual({ min: 0, max: 10 });
    expect(fitRange([-12, 3])).toEqual({ min: -15, max: 5 });
    expect(fitRange([-21, 22.5])).toEqual({ min: -25, max: 25 });
    expect(fitRange([-3, -1])).toEqual({ min: -10, max: 0 });
  });
  it('reads a run, ignoring non-numbers', () => {
    const run = tuningRun({ deviations_json: { '60': 1.5, '61': 'x' } as unknown as Record<string, number> });
    expect(seriesFromRun(run)).toEqual({ id: 'entropy', values: { 60: 1.5 } });
  });
});

describe('drawPlan: status marks', () => {
  const notes = (o: Record<number, Partial<NoteAccount>>) => Object.fromEntries(Object.entries(o).map(([m, v]) => [m, noteAccount(v)]));
  const used = { status: 'used' as const };

  it('used notes make solid segments and filled points', () => {
    const p = drawPlan({ id: 'x', values: { 60: 1, 61: 2, 62: 3 }, notes: notes({ 60: used, 61: used, 62: used }) });
    expect(p.points.every((q) => !q.derived)).toBe(true);
    expect(p.segments).toEqual([{ from: 60, to: 61, dashed: false, kind: 'used' }, { from: 61, to: 62, dashed: false, kind: 'used' }]);
  });
  it('extrapolated and filled notes are hollow points with dashed segments', () => {
    const p = drawPlan({ id: 'x', values: { 60: 1, 61: 2, 62: 3 }, notes: notes({ 60: used, 61: { status: 'filled' }, 62: { status: 'extrapolated' } }) });
    expect(p.points.map((q) => q.derived)).toEqual([false, true, true]);
    expect(p.segments.map((s) => s.dashed)).toEqual([true, true]);
  });
  it('a gap only where there is truly no value: excluded with has_deviation false', () => {
    const p = drawPlan({ id: 'x', values: { 60: 1, 62: 3 }, notes: notes({ 60: used, 61: { status: 'excluded', has_deviation: false }, 62: used }) });
    expect(p.points.map((q) => q.note)).toEqual([60, 62]);
    expect(p.segments).toEqual([]);
  });
  it('an excluded note that has a value is drawn as "from the model", not as a gap', () => {
    const p = drawPlan({ id: 'modelled_b', values: { 60: 1, 61: 2, 62: 3 }, notes: notes({ 60: used, 61: { status: 'excluded', has_deviation: true }, 62: used }) });
    expect(p.points.map((q) => [q.note, q.kind, q.derived])).toEqual([[60, 'used', false], [61, 'model_only', true], [62, 'used', false]]);
    expect(p.segments.map((s) => [s.dashed, s.kind])).toEqual([[true, 'model_only'], [true, 'model_only']]);
  });
  it('for any other method that same note is interpolated, in the interpolated line style', () => {
    const p = drawPlan({ id: 'railsback_best', values: { 60: 1, 61: 2, 62: 3 }, notes: notes({ 60: used, 61: { status: 'excluded', has_deviation: true }, 62: used }) });
    expect(p.points.map((q) => q.kind)).toEqual(['used', 'filled', 'used']);
    expect(p.segments.map((s) => s.kind)).toEqual(['filled', 'filled']);
  });
  it('a segment takes the weakest kind of its two ends (filled < model < extrapolated)', () => {
    const p = drawPlan({ id: 'modelled_b', values: { 60: 1, 61: 2, 62: 3 }, notes: notes({ 60: { status: 'filled' }, 61: { status: 'model_only' }, 62: { status: 'extrapolated' } }) });
    expect(p.segments.map((s) => s.kind)).toEqual(['model_only', 'extrapolated']);
  });
  it('at-limit notes are flagged', () => {
    const p = drawPlan({ id: 'x', values: { 60: 1 }, notes: notes({ 60: { status: 'used', at_limit: true } }) });
    expect(p.points[0].atLimit).toBe(true);
  });
  it('seriesFromRun carries the account of each note, and none for a run without', () => {
    const run = tuningRun({ algorithm: 'cri', deviations_json: { '60': 1 }, notes: { '60': noteAccount() } });
    expect(seriesFromRun(run).notes?.[60]?.status).toBe('used');
    expect(seriesFromRun(tuningRun()).notes).toBeUndefined();
  });
});

describe('fitValues and clipMarks', () => {
  const info = (status: NoteAccount['status']) => noteAccount({ status });
  const s = { id: 'x', values: { 60: 1, 61: 2, 62: 50, 63: 80 }, notes: { 60: info('used'), 61: info('filled'), 62: info('extrapolated'), 63: { ...info('excluded'), has_deviation: false } } };

  it('fits to every drawn value, extended points included, but never an excluded note', () => {
    expect(fitValues([s])).toEqual([1, 2, 50]);
  });
  it('a series with no status counts in full', () => {
    expect(fitValues([{ id: 'y', values: { 60: 9 } }])).toEqual([9]);
  });
  it('marks where a line leaves the range, at the crossing', () => {
    const pts = [{ note: 60, cents: 0 }, { note: 62, cents: 20 }, { note: 63, cents: 40 }].map((p) => ({ ...p, derived: false, kind: 'used' as const, atLimit: false }));
    const marks = clipMarks(pts, { min: -10, max: 10 });
    expect(marks).toEqual([{ note: 61, dir: 'up' }]);
  });
  it('a series that starts outside gets a mark at its first note; one inside gets none', () => {
    const out = [{ note: 60, cents: -30, derived: true, kind: 'extrapolated' as const, atLimit: false }];
    expect(clipMarks(out, { min: -10, max: 10 })).toEqual([{ note: 60, dir: 'down' }]);
    expect(clipMarks([{ note: 60, cents: 1, derived: false, kind: 'used' as const, atLimit: false }], { min: -10, max: 10 })).toEqual([]);
  });
});

describe('drawPlan: modelled B marks', () => {
  const n = noteAccount;
  it('flags the anomaly point, and only that one', () => {
    const p = drawPlan({ id: 'modelled_b', values: { 60: 1, 61: 2 }, notes: { 60: n({ status: 'used' }), 61: n({ status: 'used', b_anomaly: true }) } });
    expect(p.points.map((q) => q.anomaly)).toEqual([false, true]);
  });
});

describe('a note between two left-out notes', () => {
  it('has no line piece, so it is reported for a marker', () => {
    const info = (status: 'used' | 'excluded') => noteAccount({ status, has_deviation: status === 'used' });
    const plan = drawPlan({ id: 'entropy', values: { 36: -5, 38: -4, 39: -3 }, notes: { 35: info('excluded'), 36: info('used'), 37: info('excluded'), 38: info('used'), 39: info('used') } });
    expect([...isolatedNotes(plan)]).toEqual([36]);
  });
});

describe('outliers', () => {
  const s = (id: string, low: number) => ({ id, values: { 40: low, 41: 0 } });
  it('is a method whose span is more than the ratio times the median span', () => {
    expect(OUTLIER_SPAN_RATIO).toBe(2);
    expect(outlierIds([s('a', -10), s('b', -12), s('c', -24)])).toEqual([]);
    expect(outlierIds([s('a', -10), s('b', -12), s('c', -25)])).toEqual(['c']);
  });
  it('does not count stretch companions, and needs something to compare with', () => {
    expect(outlierIds([s('a', -10), { ...s('a', -90), variant: 'Wide' }])).toEqual([]);
    expect(outlierIds([s('a', -10), s('b', -90)])).toEqual([]);
    expect(outlierIds([])).toEqual([]);
  });
  it('gives the value farthest outside a range', () => {
    expect(farthestOutside({ id: 'a', values: { 28: -115, 29: -40, 30: 2 } }, { min: -35, max: 15 })).toEqual({ note: 28, cents: -115 });
    expect(farthestOutside(s('a', -10), { min: -35, max: 15 })).toBeNull();
  });
});

describe('notes the method does not reach (not_measured)', () => {
  const info = (status: NoteAccount['status']) => noteAccount({ status, has_deviation: status !== 'not_measured' });
  // The pinned anchor (A4) keeps a value even when it lies beyond the last octave equation.
  const s = { id: 'railsback_best', values: { 66: 1, 67: 2, 69: 0 }, notes: { 66: info('used'), 67: info('used'), 68: info('not_measured'), 69: info('used'), 70: info('not_measured') } };
  it('are gaps: no line is drawn across them', () => {
    const plan = drawPlan(s);
    expect(plan.gaps).toEqual([68, 70]);
    expect(plan.segments.map((x) => [x.from, x.to])).toEqual([[66, 67]]);
  });
});

describe('curveAt', () => {
  const series = [{ id: 'a', values: { 60: 0, 62: 0 } }, { id: 'b', values: { 60: 20, 62: 20 } }, { id: 'a', variant: 'Wide', values: { 60: 40, 62: 40 } }];
  const xOf = (m: number) => (m - 60) * 100;
  const at = (x: number, y: number) => curveAt(series, { x, y }, xOf, (c) => c);
  it('finds the nearest line under a point, and no stretch companion', () => {
    expect(at(50, 3)).toBe('a');
    expect(at(150, 17)).toBe('b');
    expect(at(50, 10)).toBeNull();
    expect(at(50, 40)).toBeNull();
  });
});

describe('the dots and the fitted line', () => {
  const dot = (note: number, value: number, kind: Dot['kind'] = 'measured'): Dot => ({ note, value, kind });

  it('a wrong key does not stretch the axis, and is outside it', () => {
    const dots = [...Array.from({ length: 40 }, (_, i) => dot(40 + i, -10)), dot(30, -300), dot(31, 200, 'doubtful')];
    const range = fitRange(trimmedValues(dots));
    expect(range).toEqual({ min: -10, max: 0 });
    expect([-300, -10, 200].map((v) => outside(v, range))).toEqual(['down', null, 'up']);
  });
  it('is dotted over a missing key or a B not measured', () => {
    const values = { 40: 1, 41: 1, 42: 1, 43: 1, 45: 1 };
    const segments = fittedLine(values, new Set([40, 41, 42, 45]));
    expect(segments.map((s) => [s.from, s.dotted])).toEqual([[40, false], [41, false], [42, true], [43, true]]);
  });
});
