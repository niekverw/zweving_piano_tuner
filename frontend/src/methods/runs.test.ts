import { describe, it, expect } from 'vitest';
import { latestRunsByAlgorithm, latestDoneRunsByAlgorithm, doneRunFor } from './runs';
import type { TuningRun } from '../types';
import { tuningRun } from '../test/factories';

let nextId = 1;
const run = (algorithm: string, status: string, created_at: string, withDev = status === 'done'): TuningRun =>
  tuningRun({ id: nextId++, algorithm, status, created_at, deviations_json: withDev ? { '60': 0 } : null });

describe('latestDoneRunsByAlgorithm', () => {
  it('returns at most one run per algorithm: the latest done one', () => {
    const runs = [
      run('entropy', 'done', '2026-01-01T10:00:00'),
      run('entropy', 'done', '2026-01-02T10:00:00'),
      run('entropy', 'done', '2026-01-01T12:00:00'),
      run('railsback_pfd', 'done', '2026-01-01T10:00:00'),
    ];
    const out = latestDoneRunsByAlgorithm(runs);
    expect(out.map((r) => r.algorithm).sort()).toEqual(['entropy', 'railsback_pfd']);
    expect(out.find((r) => r.algorithm === 'entropy')!.created_at).toBe('2026-01-02T10:00:00');
  });

  it('a newer failed or running run does not hide an older done run', () => {
    const out = latestDoneRunsByAlgorithm([
      run('entropy', 'done', '2026-01-01T10:00:00'),
      run('entropy', 'failed', '2026-01-02T10:00:00'),
      run('entropy', 'running', '2026-01-03T10:00:00'),
    ]);
    expect(out).toHaveLength(1);
    expect(out[0].status).toBe('done');
  });

  it('ignores done runs without deviations', () => {
    expect(latestDoneRunsByAlgorithm([run('entropy', 'done', '2026-01-01T10:00:00', false)])).toEqual([]);
  });
});

describe('latestRunsByAlgorithm', () => {
  it('keeps the newest run of any status, breaking ties by id', () => {
    const a = run('entropy', 'done', '2026-01-01T10:00:00');
    const b = run('entropy', 'failed', '2026-01-01T10:00:00');
    expect(latestRunsByAlgorithm([a, b])).toEqual([b]);
  });
});

describe('runs of different profiles', () => {
  const p = (algorithm: string, profile: string, created_at: string, status = 'done') => ({ ...run(algorithm, status, created_at), profile });

  it('takes the run of the preferred profile for that method, and the latest for the others', () => {
    const runs = [p('modelled_b', 'default', '2026-01-02T10:00:00'), p('modelled_b', 'wide', '2026-01-01T10:00:00'), p('entropy', 'default', '2026-01-01T10:00:00')];
    const out = latestDoneRunsByAlgorithm(runs, { modelled_b: 'wide' });
    expect(out.find((r) => r.algorithm === 'modelled_b')!.profile).toBe('wide');
    expect(out.find((r) => r.algorithm === 'entropy')!.profile).toBe('default');
  });

  it('falls back to the method\'s latest run when it has none of the preferred profile (a list with one run per method)', () => {
    const out = latestDoneRunsByAlgorithm([p('modelled_b', 'default', '2026-01-01T10:00:00')], { modelled_b: 'wide' });
    expect(out[0].profile).toBe('default');
  });

  it('a running run of the preferred profile is what the status shows; the done list keeps the older done one of that profile', () => {
    const runs = [p('modelled_b', 'wide', '2026-01-01T10:00:00'), p('modelled_b', 'wide', '2026-01-02T10:00:00', 'running')];
    expect(latestRunsByAlgorithm(runs, { modelled_b: 'wide' })[0].status).toBe('running');
    expect(latestDoneRunsByAlgorithm(runs, { modelled_b: 'wide' })[0].status).toBe('done');
  });

  it('doneRunFor finds one method and profile; a missing profile counts as the default', () => {
    const a = p('modelled_b', 'wide', '2026-01-01T10:00:00');
    expect(doneRunFor([a, p('modelled_b', 'mild', '2026-01-03T10:00:00')], 'modelled_b', 'wide')).toBe(a);
    expect(doneRunFor([a], 'modelled_b', 'mild')).toBeUndefined();
    expect(doneRunFor([run('modelled_b', 'done', '2026-01-01T10:00:00')], 'modelled_b', 'default')).toBeDefined();
  });
});
