import { describe, it, expect } from 'vitest';
import { curveStatus, methodState, type CurveStatusInput } from './curveStatus';
import type { TuningRun } from '../../types';
import { tuningRun } from '../../test/factories';

const run = (id: number, algorithm: string, status: string, extra: Partial<TuningRun> = {}): TuningRun => tuningRun({
  id, algorithm, status, deviations_json: status === 'done' ? { '60': 1 } : null, out_of_date: status === 'done' ? false : null, ...extra,
});
const offered = ['modelled_b', 'entropy', 'railsback_pfd'];
const base = (over: Partial<CurveStatusInput> = {}): CurveStatusInput => ({
  runs: offered.map((a, i) => run(i + 1, a, 'done')), offeredIds: offered, outOfDateResults: 0, recordingVersions: { 60: '2026-01-01T09:00:00' }, recordedCount: 20, neededCount: 12, ...over,
});

describe('curveStatus', () => {
  it('everything fine: nothing to say and no button', () => {
    const s = curveStatus(base());
    expect(s).toEqual({ kind: 'upToDate', text: null, action: null });
  });

  it('notes recorded after the last run come first, with a count', () => {
    const s = curveStatus(base({ recordingVersions: { 60: '2026-01-01T11:00:00', 61: '2026-01-01T12:00:00', 62: '2026-01-01T09:00:00' }, outOfDateResults: 3 }));
    expect(s).toMatchObject({ kind: 'outOfDate', action: 'reanalyse', text: 'Curves out of date: 2 newer recordings' });
    expect(curveStatus(base({ recordingVersions: { 60: '2026-01-01T11:00:00' } })).text).toContain('1 newer recording');
  });

  it('then a changed calculation: one reason, whether it is the notes or one method, and however many', () => {
    const text = 'Curves out of date: the calculation has changed';
    expect(curveStatus(base({ outOfDateResults: 2 }))).toMatchObject({ kind: 'outOfDate', text, action: 'reanalyse' });
    const one = [run(1, 'modelled_b', 'done', { out_of_date: true }), run(2, 'entropy', 'done'), run(3, 'railsback_pfd', 'done')];
    expect(curveStatus(base({ runs: one })).text).toBe(text);
  });

  it('says neither up to date nor out of date before the note measurements have arrived', () => {
    expect(curveStatus(base({ notesLoaded: false }))).toEqual({ kind: 'loading', text: 'Checking the curves…', action: null });
  });

  it('an unknown flag (null) does not make the curves out of date', () => {
    expect(curveStatus(base({ runs: offered.map((a, i) => run(i + 1, a, 'done', { out_of_date: null })) })).kind).toBe('upToDate');
  });

  it('running shows how many of the offered methods have finished, and has no button', () => {
    const runs = [run(1, 'modelled_b', 'done'), run(2, 'entropy', 'running'), run(3, 'railsback_pfd', 'pending')];
    expect(curveStatus(base({ runs }))).toEqual({ kind: 'running', text: 'Calculating 1/3…', action: null });
  });

  it('a failure names the method, or counts them, and offers to try again', () => {
    const runs = [run(1, 'modelled_b', 'done'), run(2, 'entropy', 'failed'), run(3, 'railsback_pfd', 'done')];
    expect(curveStatus(base({ runs }))).toEqual({ kind: 'failed', text: 'Entropy, per-octave limits (Szwajcowski & Pilch) failed', action: 'retry' });
    expect(curveStatus(base({ runs: [run(1, 'modelled_b', 'failed'), run(2, 'entropy', 'failed')] })).text).toBe('2 methods failed');
  });

  it('too few notes for a method is no failure: it says what to record, until there are newer recordings', () => {
    const short = { error_message: 'Not enough notes yet. This method needs at least 3 notes below middle C.' };
    const runs = [run(2, 'entropy', 'done'), run(1, 'modelled_b', 'failed', short)];
    expect(curveStatus(base({ runs }))).toEqual({ kind: 'needMore', text: 'Not enough notes yet. Zweving curve: This method needs at least 3 notes below middle C.', action: null });
    expect(curveStatus(base({ runs: runs.slice(1), recordingVersions: { 40: '2026-01-01T11:00:00' } }))).toMatchObject({ kind: 'outOfDate', action: 'reanalyse' });
    expect(methodState(runs[1])).toEqual({ text: short.error_message, action: 'Recalculate' });
  });

  it('says it is loading, not that nothing was run, until the runs arrived', () => {
    expect(curveStatus(base({ runs: [], loaded: false }))).toEqual({ kind: 'loading', text: 'Loading curves…', action: null });
    expect(curveStatus(base({ loaded: false })).kind).toBe('upToDate');
  });

  it('before any run: analyse; with too few notes: say how many more', () => {
    expect(curveStatus(base({ runs: [] }))).toEqual({ kind: 'notRun', text: 'No curves yet', action: 'analyse' });
    expect(curveStatus(base({ runs: [], recordedCount: 9 }))).toEqual({ kind: 'needMore', text: 'Record 3 more notes (9/12)', action: null });
  });

  it('methods that are not offered (hidden) do not count', () => {
    const runs = [...offered.map((a, i) => run(i + 1, a, 'done')), run(9, 'cri', 'failed')];
    expect(curveStatus(base({ runs })).kind).toBe('upToDate');
  });
});
