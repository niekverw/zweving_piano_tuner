import { describe, it, expect } from 'vitest';
import { bPrior } from '../audio/enginePitch/fit';
import { midiToEtFreq } from '../utils/midi';
import { RAILSBACK_REFERENCE_DEVIATIONS } from './railsbackReference';
import { defaultTarget, targetFor, ET_ID, REFERENCE_ID } from './targetChoice';

const devs = (m: Record<string, Record<string, number>>) => (id: string) => m[id];

describe('defaultTarget', () => {
  it('is the Zweving curve when it has a run', () => {
    expect(defaultTarget(['entropy', 'modelled_b'])).toBe('modelled_b');
  });
  it('is the generic curve when only other methods have a run, and ET with none', () => {
    expect(defaultTarget(['railsback_pfd', 'entropy'])).toBe(REFERENCE_ID);
    expect(defaultTarget([])).toBe(ET_ID);
  });
});

describe('targetFor', () => {
  const d = devs({ modelled_b: { '60': 3.7 } });
  it('ET is always 0', () => expect(targetFor(ET_ID, 99, d, {})).toEqual({ kind: 'ok', cents: 0 }));
  it('a method gives its value, and none for a note it has no value for', () => {
    expect(targetFor('modelled_b', 60, d, {})).toEqual({ kind: 'ok', cents: 3.7 });
    expect(targetFor('modelled_b', 61, d, {})).toEqual({ kind: 'none' });
    expect(targetFor('railsback_pfd', 60, d, {})).toEqual({ kind: 'none' });
  });
  it('a value of zero is a target, not a missing one', () => {
    expect(targetFor('modelled_b', 60, devs({ modelled_b: { '60': 0 } }), {})).toEqual({ kind: 'ok', cents: 0 });
  });
  it('the generic curve uses its own table', () => {
    expect(targetFor(REFERENCE_ID, 60, d, { 60: -1.5 })).toEqual({ kind: 'ok', cents: -1.5 });
    expect(targetFor(REFERENCE_ID, 10, d, {})).toEqual({ kind: 'none' });
  });
});

describe('the generic curve', () => {
  it('is a target for f0: with an average B the first partial comes out where the 1943 graph has it (REF-01)', () => {
    const above = (midi: number) => 600 * Math.log2(1 + bPrior(midiToEtFreq(midi)));
    const firstPartial = (midi: number) => RAILSBACK_REFERENCE_DEVIATIONS[midi] + above(midi) - above(69);
    // The smooth reading of the graph, in cents: C1, C2, C4, A4, C6, C7, A7.
    for (const [midi, cents] of [[24, -28], [36, -8.5], [60, -1.5], [69, 0], [84, 2.5], [96, 12], [105, 26]]) {
      expect(Math.abs(firstPartial(midi) - cents)).toBeLessThan(1);
    }
  });
});
