import { expect, it } from 'vitest';
import type { AnalysisResult, TuningRun } from '../../types';
import { keyB } from './keyB';

const run = (created_at: string, model_B: number | null, status = 'done') =>
  ({ status, created_at, notes: { 90: { model_B } } }) as unknown as TuningRun;
const analysis = { B: 2e-3 } as AnalysisResult;

it('the piano\'s B at a key: the newest model, else the measured one, else none', () => {
  expect(keyB(90, [run('2026-01-01', 3e-3), run('2026-02-01', 4e-3), run('2026-03-01', 5e-3, 'error'), run('2026-04-01', null)], analysis)).toBe(4e-3);
  expect(keyB(90, [run('2026-01-01', null)], analysis)).toBe(2e-3);
  expect(keyB(91, [run('2026-01-01', 3e-3)], null)).toBeNull();
});
