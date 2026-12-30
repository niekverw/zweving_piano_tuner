import { describe, it, expect } from 'vitest';
import {
  centsToScopeX, pushScopeSample, dampMarker, 
  advanceStrobePhase, STROBE_MAX_DT_MS, strobeTurnsPerS, scopeMessage,
} from './meterMath';
import { IN_TUNE_ENTER_CENTS } from './tuneState';
import { midiToEtFreq } from '../../utils/midi';

describe('centsToScopeX', () => {
  it('puts 0 cents in the middle and +/-50 at the edges', () => {
    expect(centsToScopeX(0)).toBe(0.5);
    expect(centsToScopeX(-50)).toBeCloseTo(0);
    expect(centsToScopeX(50)).toBeCloseTo(1);
  });
  it('is symmetric, increasing and clamps beyond the scale', () => {
    for (const c of [1, 3, 7, 30, 49]) expect(centsToScopeX(c) + centsToScopeX(-c)).toBeCloseTo(1);
    expect(centsToScopeX(10)).toBeGreaterThan(centsToScopeX(5));
    expect(centsToScopeX(500)).toBeCloseTo(1);
    expect(centsToScopeX(-500)).toBeCloseTo(0);
  });
});

describe('scope history buffer', () => {
  it('keeps samples inside the window and drops older ones', () => {
    let h = pushScopeSample([], 0, 1);
    h = pushScopeSample(h, 1000, 2);
    h = pushScopeSample(h, 3500, 3);
    expect(h.map((s) => s.cents)).toEqual([2, 3]);
  });
  it('keeps null readings so the trace breaks where there was no signal', () => {
    const h = pushScopeSample(pushScopeSample([], 0, 1), 100, null);
    expect(h).toHaveLength(2);
    expect(h[1].cents).toBeNull();
  });
  it('does not change the array it was given', () => {
    const a = [{ t: 0, cents: 1 }];
    pushScopeSample(a, 10_000, 2);
    expect(a).toHaveLength(1);
  });
});

describe('dampMarker', () => {
  it('settles within about 0.3 s and never overshoots', () => {
    let x = 0;
    for (let t = 0; t < 300; t += 33) { x = dampMarker(x, 10, 33); expect(x).toBeLessThanOrEqual(10); }
    expect(x).toBeGreaterThan(9);
  });
});

describe('advanceStrobePhase', () => {
  it('turns at the given speed, whatever the frame rate', () => {
    // 0.25 turns per second for 1 s at 60 fps and at 30 fps
    let a = 0;
    for (let i = 0; i < 60; i++) a = advanceStrobePhase(a, 0.25, 1000 / 60);
    let b = 0;
    for (let i = 0; i < 30; i++) b = advanceStrobePhase(b, 0.25, 1000 / 30);
    expect(a).toBeCloseTo(90);
    expect(b).toBeCloseTo(90);
  });
  it('rotates the other way for negative error', () => {
    expect(advanceStrobePhase(0, -0.1, 100)).toBeLessThan(0);
  });
  it('stands still without a pitch', () => {
    expect(advanceStrobePhase(123, null, 16)).toBe(123);
  });
  it('does not jump after a long pause (hidden tab)', () => {
    expect(advanceStrobePhase(0, 1, 60_000)).toBeCloseTo(360 * (STROBE_MAX_DT_MS / 1000));
  });
});

describe('strobeTurnsPerS', () => {
  it('stands still without a direction', () => {
    expect(strobeTurnsPerS(null, 261.63)).toBeNull();
    expect(strobeTurnsPerS({ arrow: null, cents: -105 }, 261.63)).toBeNull();
    expect(strobeTurnsPerS({ arrow: '✓', cents: 0.4 }, 261.63)).toBeNull();
    expect(strobeTurnsPerS({ arrow: '↑', cents: null }, 261.63)).toBeNull();
    expect(strobeTurnsPerS({ arrow: '↑', cents: 5 }, null)).toBeNull();
  });

  it('turns at the speed of the shown cents when a direction is given', () => {
    const up = strobeTurnsPerS({ arrow: '↑', cents: -20 }, 440) as number;
    const down = strobeTurnsPerS({ arrow: '↓', cents: 20 }, 440) as number;
    expect(up).toBeLessThan(0);
    expect(down).toBeGreaterThan(0);
    expect(down).toBeCloseTo(440 * (Math.pow(2, 20 / 1200) - 1), 6);
  });

  it('slows down gradually above C6, but still clearly turns just outside in tune', () => {
    const at = (midi: number) => strobeTurnsPerS({ arrow: '↓', cents: IN_TUNE_ENTER_CENTS }, midiToEtFreq(midi)) as number;
    const beat = (midi: number) => midiToEtFreq(midi) * (2 ** (IN_TUNE_ENTER_CENTS / 1200) - 1);
    expect(at(84)).toBeCloseTo(beat(84), 6);
    for (let midi = 85; midi <= 108; midi++) {
      expect(at(midi) / beat(midi)).toBeLessThan(at(midi - 1) / beat(midi - 1));
      // never slower than the same error at middle C
      expect(at(midi)).toBeGreaterThan(at(60));
    }
  });
});

describe('scopeMessage', () => {
  const g = (kind: string, heardMidi: number | null = null) => ({ kind, heardMidi }) as never;
  it('says what is wrong when there is no marker', () => {
    expect(scopeMessage(null)).toBe('NO SIGNAL');
    expect(scopeMessage(g('silent'))).toBe('NO SIGNAL');
    expect(scopeMessage(g('wrongNote', 62))).toBe('WRONG NOTE: HEARD D4');
    expect(scopeMessage(g('wrongNote', 61))).toBe('WRONG NOTE: HEARD C#4');
    expect(scopeMessage(g('wrongNote'))).toBe('WRONG NOTE');
  });
  it('says nothing while a marker is drawn', () => {
    expect(scopeMessage(g('raise'))).toBeNull();
    expect(scopeMessage(g('unstable'))).toBeNull();
  });
});
