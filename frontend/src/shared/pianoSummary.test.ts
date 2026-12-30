import { describe, it, expect } from 'vitest';
import { stepStatuses, type StepInput } from './pianoSummary';
import { offeredIds } from '../methods';
import type { TuningRun } from '../types';
import { tuningRun } from '../test/factories';

const run = (algorithm: string, status: string, id: number): TuningRun => tuningRun({ id, algorithm, status });

const steps = (input: Partial<StepInput> = {}) => stepStatuses({
  piano: { key_min: 48, key_max: 72 }, keyStatuses: {}, results: {}, runs: [], resultsLoaded: true, runsLoaded: true, offered: offeredIds(), ...input,
});

describe('stepStatuses', () => {
  it('says so when nothing is there yet', () => {
    expect(steps()).toEqual({ record: 'not started', analysis: null, tune: 'needs a curve' });
  });

  it('counts recorded keys out of all keys, whatever their quality, ignoring keys out of range', () => {
    expect(steps({ keyStatuses: { 60: 'done', 61: 'suspect', 62: 'analyzing', 20: 'done' } }).record).toBe('3 of 25');
  });

  it('says what is running and what is missing, and nothing when there is a curve to tune to', () => {
    expect(steps({ runs: [run('railsback_pfd', 'done', 1)] })).toMatchObject({ analysis: null, tune: null });
    expect(steps({ runs: [run('entropy', 'running', 1)] }).analysis).toBe('1 running');
    // A reference-only method is nothing to tune to, and a method that is not offered does not count.
    expect(steps({ runs: [run('entropy', 'done', 1)] }).tune).toBe('needs a curve');
    expect(steps({ runs: [run('not_offered', 'done', 1), run('not_offered', 'running', 2)] })).toMatchObject({ analysis: null, tune: 'needs a curve' });
  });

  it('claims nothing while loading', () => {
    expect(steps({ resultsLoaded: false, runsLoaded: false })).toEqual({ record: '…', analysis: null, tune: null });
    expect(steps({ offered: null })).toMatchObject({ analysis: null, tune: null });
    expect(steps({ results: { 60: { f0_hz: 261 } } }).record).toBe('…');
  });
});
