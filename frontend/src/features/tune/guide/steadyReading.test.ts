import { describe, expect, it } from 'vitest';
import { computeGuidance, initialGuidanceMemory, type Guidance, type GuidanceKind, type UnsureReason } from '../guidance';
import { markFor, readingLine, updateSteadyReading, type SteadyInput, type SteadyState } from './steadyReading';
import { stringsOf } from '../../../shared/strings';

const layout = { singlesEnd: 28, pairsEnd: 44 };
const [centre, left] = stringsOf(60, layout);
const [other] = stringsOf(62, layout);
const real = computeGuidance(initialGuidanceMemory(), {
  nowMs: 0, micOn: false, calibrating: false, a4: 440, selectedMidi: 60, targetHz: 261.6, f0Hz: null, readingMs: 0,
  confidence: 0, confidenceThreshold: 0.6, f0Cents: null, partialCents: null, ownShare: 1, partialsExpected: true,
});
const g = (kind: GuidanceKind, cents: number | null = null, reason: UnsureReason | null = null): Guidance =>
  ({ ...real, kind, cents, reason, estimates: 'both' });
const silent = g('silent');
const raise = g('raise', -7.3);
const base: SteadyInput = { step: centre, targetHz: 261.6, mic: 'a', playback: false, guidance: silent };
const run = (...inputs: Partial<SteadyInput>[]) =>
  inputs.reduce<SteadyState | null>((s, i) => updateSteadyReading(s, { ...base, ...i }), null)!;

describe('which readings are held', () => {
  it.each(['raise', 'inTune'] as const)('takes %s', (kind) => {
    expect(run({ guidance: g(kind, 1.2) }).reading).toEqual({ cents: 1.2, oneEstimate: false });
  });

  it.each([
    ['silent', null], ['wrongNote', null], ['unstable', 'lowConfidence'], ['unconfirmed', 'noPartials'],
  ] as const)('%s (%s) neither gives a reading nor drops the held one', (kind, reason) => {
    const state = g(kind, -40, reason);
    expect(run({ guidance: state }).reading).toBeNull();
    expect(run({ guidance: raise }, { guidance: state }).reading?.cents).toBe(-7.3);
  });

  it('flags a reading with one estimate', () => {
    expect(run({ guidance: { ...raise, estimates: 'f0-only' } }).reading?.oneEstimate).toBe(true);
  });
});

describe('when it is dropped', () => {
  it('drops it when the pitch moves', () => {
    expect(run({ guidance: raise }, { guidance: g('unstable', -5, 'moving') }).reading).toBeNull();
  });

  it.each<[string, Partial<SteadyInput>]>([
    ['note', { step: other }], ['string', { step: left }], ['microphone', { mic: 'b' }],
  ])('a change of %s: the sound still ringing is not taken until there has been silence', (_, change) => {
    const moved = run({ guidance: raise }, { ...change, guidance: raise });
    expect(moved.reading).toBeNull();
    const later = updateSteadyReading(moved, { ...base, ...change, guidance: g('unstable', -7, 'settling') });
    expect(updateSteadyReading(later, { ...base, ...change, guidance: raise }).reading).toBeNull();
    const quiet = updateSteadyReading(later, { ...base, ...change, guidance: silent });
    expect(updateSteadyReading(quiet, { ...base, ...change, guidance: raise }).reading?.cents).toBe(-7.3);
  });

  it('a new target drops it, and the next reading is against the new one', () => {
    expect(run({ guidance: raise }, { targetHz: 262, guidance: silent }).reading).toBeNull();
    expect(run({ guidance: raise }, { targetHz: 262, guidance: g('raise', -9) }).reading?.cents).toBe(-9);
    expect(run({ guidance: raise, targetHz: null }).reading).toBeNull();
  });

  it('a playback neither adds nor removes, and needs silence after it', () => {
    const played = run({ guidance: raise }, { playback: true, guidance: g('lower', 20) }, { playback: true, guidance: g('unstable', 3, 'moving') });
    expect(played.reading?.cents).toBe(-7.3);
    expect(updateSteadyReading(played, { ...base, guidance: g('lower', 20) }).reading?.cents).toBe(-7.3);
    expect(run({ playback: true, guidance: raise }).reading).toBeNull();
  });
});

describe('what is said of it', () => {
  const large = { weak: false, frozen: false };
  it.each<[string, SteadyState, Parameters<typeof readingLine>[1], string | null]>([
    ['the large number is the reading', run({ guidance: raise }), large, null],
    ['silence', run({ guidance: raise }, { guidance: silent }), null, 'Last steady reading −7.3 ¢'],
    ['a playback', run({ guidance: raise }, { playback: true, guidance: g('lower', 20) }), large, 'Last steady reading −7.3 ¢'],
    ['the number is kept during the chime', run({ guidance: raise }, { guidance: silent }), { ...large, frozen: true }, null],
    ['a clear number that would not be saved', run({ playback: true, guidance: raise }), large, 'No steady reading yet'],
  ])('%s', (_, state, number, line) => expect(readingLine(state, number)).toBe(line));
});

describe('marking', () => {
  it('never yields a value without a reading', () => {
    const noReading: (SteadyState | null)[] = [
      null,
      run({}),
      run({ guidance: null }),
      run({ guidance: g('raise', null) }),
      run({ guidance: g('raise', NaN) }),
      run({ guidance: g('unconfirmed', 0, 'noPartials') }),
      run({ guidance: raise }, { step: left, guidance: silent }),
      run({ guidance: raise }, { guidance: g('unstable', 0, 'moving') }),
    ];
    for (const state of noReading) {
      expect(markFor(state)).toEqual({ cents: null, oneEstimate: null });
    }
  });

  it('saves the held reading through silence, and a true zero as zero', () => {
    expect(markFor(run({ guidance: raise }, { guidance: silent })).cents).toBe(-7.3);
    expect(markFor(run({ guidance: g('inTune', 0) })).cents).toBe(0);
  });
});
