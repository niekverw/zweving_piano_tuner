import { describe, it, expect } from 'vitest';
import {
  nextInTune, IN_TUNE_ENTER_CENTS, IN_TUNE_LEAVE_CENTS,
} from './tuneState';

describe('nextInTune (hysteresis)', () => {
  it('enters at the enter threshold and not before', () => {
    expect(nextInTune(false, IN_TUNE_ENTER_CENTS)).toBe(true);
    expect(nextInTune(false, IN_TUNE_ENTER_CENTS + 0.01)).toBe(false);
    expect(nextInTune(false, -IN_TUNE_ENTER_CENTS)).toBe(true);
  });

  it('stays in tune up to the leave threshold, then leaves', () => {
    expect(nextInTune(true, 2.0)).toBe(true);
    expect(nextInTune(true, IN_TUNE_LEAVE_CENTS)).toBe(true);
    expect(nextInTune(true, IN_TUNE_LEAVE_CENTS + 0.01)).toBe(false);
    expect(nextInTune(true, -(IN_TUNE_LEAVE_CENTS + 0.01))).toBe(false);
  });

  it('is never in tune without a pitch', () => {
    expect(nextInTune(true, null)).toBe(false);
    expect(nextInTune(false, null)).toBe(false);
  });
});
