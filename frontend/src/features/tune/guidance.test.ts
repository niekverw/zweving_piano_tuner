import { describe, it, expect } from 'vitest';
import { hasValidReading, computeGuidance, initialGuidanceMemory, type GuidanceInput, type GuidanceMemory, type Guidance } from './guidance';
import { midiToEtFreq } from '../../utils/midi';
import {
  STABLE_MIN_MS, SINGLE_ESTIMATE_MAX_CENTS, DROPOUT_HOLD_MS, STALE_READING_MS,
  IN_TUNE_ENTER_CENTS, IN_TUNE_LEAVE_CENTS, WRONG_NOTE_CENTS, MIN_OWN_SHARE, PARTIALS_AGREE_CENTS,
} from './tuneState';

const C4 = 60;
const target = midiToEtFreq(C4);
const hzAt = (cents: number, base = target) => base * Math.pow(2, cents / 1200);

function make(over: Partial<GuidanceInput> = {}): GuidanceInput {
  return {
    nowMs: 1000, micOn: true, calibrating: false, a4: 440, selectedMidi: C4, targetHz: target,
    f0Hz: hzAt(-10), readingMs: 1000, confidence: 0.9, confidenceThreshold: 0.6,
    f0Cents: -10, partialCents: -10, ownShare: 1, partialsExpected: true, ...over,
  };
}

/** Feed the same steady reading every 33 ms for `ms` and return the last guidance. */
function run(mem: GuidanceMemory, over: Partial<GuidanceInput>, ms: number, start = 1000): Guidance {
  let g!: Guidance;
  for (let t = start; t <= start + ms; t += 33) g = computeGuidance(mem, make({ ...over, nowMs: t, readingMs: t }));
  return g;
}

describe('computeGuidance: states without an instruction', () => {
  it('a stale detector reading counts as silent', () => {
    const g = computeGuidance(initialGuidanceMemory(), make({ nowMs: 5000, readingMs: 5000 - STALE_READING_MS - 1, partialCents: null }));
    expect(g.kind).toBe('silent');
  });

  it('low confidence: grey number, no direction', () => {
    const g = computeGuidance(initialGuidanceMemory(), make({ confidence: 0.3 }));
    expect(g.kind).toBe('unstable');
    expect(g.reason).toBe('lowConfidence');
    expect(g.arrow).toBeNull();
    expect(g.tone).toBe('muted');
  });
});

describe('computeGuidance: wrong note (the B3 vs C4 screenshot)', () => {
  const b3 = midiToEtFreq(C4 - 1);
  const wrong = { f0Hz: hzAt(-5, b3), f0Cents: -105.3, partialCents: -7.0, confidence: 0.92 };

  it('says what it hears, offers the switch, and gives no number or arrow', () => {
    const g = computeGuidance(initialGuidanceMemory(), make(wrong));
    expect(g.kind).toBe('wrongNote');
    expect(g.headline).toBe('Hearing B3, not C4');
    expect(g.heardMidi).toBe(C4 - 1);
    expect(g.switchToMidi).toBe(C4 - 1);
    expect(g.cents).toBeNull();
    expect(g.meterCents).toBeNull();
    expect(g.arrow).toBeNull();
    expect(g.detail).not.toMatch(/raise|lower/i);
  });

  it('does not claim certainty: a flat string of the right note is described as a guess', () => {
    const g = computeGuidance(initialGuidanceMemory(), make(wrong));
    expect(g.detail).toMatch(/If this is the C4 string, it may be about \d+ ¢ too low\. Check the key\./);
  });

  it('takes a string near its target for the selected note, also when that target lies nearer the key below', () => {
    const low = hzAt(-61);          // E1 on a CP70: more than half a semitone below the key
    const g = run(initialGuidanceMemory(), { targetHz: low, f0Hz: hzAt(-1, low), f0Cents: -1, partialCents: -1 }, STABLE_MIN_MS + 500);
    expect(g.kind).toBe('inTune');
    expect(computeGuidance(initialGuidanceMemory(), make({ targetHz: low, f0Hz: hzAt(-60, low), f0Cents: -60, partialCents: -60 })).kind).toBe('wrongNote');
  });

  it('says they agree when the partials read the same as the pitch, and still gives no arrow', () => {
    const g = computeGuidance(initialGuidanceMemory(), make({ ...wrong, partialCents: -103 }));
    expect(g.detail).toBe('Either C4 is 105 ¢ too low, or B3 is sounding. Check the key.');
    expect(g.arrow).toBeNull();
    const same = computeGuidance(initialGuidanceMemory(), make({ targetHz: hzAt(30), f0Hz: hzAt(-30), partialCents: -60 }));
    expect(same.headline).toBe('Far from C4');
    expect(same.heardMidi).toBeNull();
    expect(same.detail).toBe('Pitch and partials are both 60 ¢ too low. Check the note and string.');
    expect(same.arrow).toBeNull();
  });

  it('names the note by the pitch of the piano: 60 cents above its target at A4 = 435 is the next key', () => {
    const at435 = midiToEtFreq(C4, 435);
    const over = { targetHz: at435, f0Hz: hzAt(60, at435), f0Cents: 60, partialCents: 60 };
    expect(computeGuidance(initialGuidanceMemory(), make({ ...over, a4: 435 })).heardMidi).toBe(C4 + 1);
    expect(computeGuidance(initialGuidanceMemory(), make(over)).headline).toBe('Far from C4');
  });

  it('agrees up to PARTIALS_AGREE_CENTS and disagrees beyond it', () => {
    const at = (partialCents: number) => computeGuidance(initialGuidanceMemory(), make({ ...wrong, f0Hz: hzAt(-100), partialCents })).detail;
    expect(at(-100 + PARTIALS_AGREE_CENTS - 0.1)).toMatch(/^Either/);
    expect(at(-100 + PARTIALS_AGREE_CENTS + 0.1)).toMatch(/But the partials say/);
  });

  it('never gives an instruction, however long it is held', () => {
    const mem = initialGuidanceMemory();
    const g = run(mem, wrong, 2000);
    expect(g.kind).toBe('wrongNote');
  });

  it('octave error of the detector: named as an octave, possibly an overtone, still no arrow', () => {
    const g = computeGuidance(initialGuidanceMemory(), make({ f0Hz: target * 2, f0Cents: 1200 }));
    expect(g.kind).toBe('wrongNote');
    expect(g.headline).toBe('Hearing C5, not C4');
    expect(g.detail).toMatch(/an octave above C4. It may be a higher partial/);
    expect(g.arrow).toBeNull();
    const low = computeGuidance(initialGuidanceMemory(), make({ f0Hz: target / 2, f0Cents: -1200 }));
    expect(low.detail).toMatch(/an octave below C4/);
    expect(low.detail).not.toMatch(/higher partial/);
  });

  it('weak signal on a wrong note makes no note claim at all', () => {
    const g = computeGuidance(initialGuidanceMemory(), make({ ...wrong, confidence: 0.2 }));
    expect(g.kind).toBe('unstable');
  });
});

describe('computeGuidance: f0 and partials are not compared', () => {
  it('low confidence still shows a valid partials number, dim, with no direction', () => {
    const g = computeGuidance(initialGuidanceMemory(), make({ confidence: 0.3, partialCents: -7 }));
    expect(g.reason).toBe('lowConfidence');
    expect(g.cents).toBe(-7);
    expect(g.arrow).toBeNull();
    const none = computeGuidance(initialGuidanceMemory(), make({ confidence: 0.3, partialCents: null }));
    expect(none.cents).toBeNull();
  });

  it('a large f0-versus-partials difference gives the partials number and a direction', () => {
    // f0 +9 (bass FFT bin error), partials -4: no gate, the number is the partials estimate.
    const g = run(initialGuidanceMemory(), { f0Cents: 9, partialCents: -4 }, 800);
    expect(g.kind).toBe('raise');
    expect(g.cents).toBe(-4);
    expect(g.f0Cents).toBe(9);
    expect(g.partialCents).toBe(-4);
  });

  it('with no usable f0 but a valid partials estimate the number is still shown', () => {
    const g = run(initialGuidanceMemory(), { f0Hz: null, f0Cents: null, partialCents: -6 }, 800);
    expect(g.cents).toBe(-6);
    expect(g.kind).toBe('raise');
  });
});

describe('computeGuidance: instructions', () => {
  it('raise only after STABLE_MIN_MS of steady, matching, agreeing readings', () => {
    const mem = initialGuidanceMemory();
    const early = run(mem, {}, STABLE_MIN_MS - 100);
    expect(early.kind).toBe('unstable');
    expect(early.reason).toBe('settling');
    expect(early.arrow).toBeNull();
    const later = run(mem, {}, 600, 1000 + STABLE_MIN_MS - 100 + 33);
    expect(later.kind).toBe('raise');
    expect(later.arrow).toBe('↑');
    expect(later.headline).toBe('RAISE');
    expect(later.cents).toBe(-10);
  });

  it('in tune when both estimates are inside the enter window', () => {
    const g = run(initialGuidanceMemory(), { f0Cents: 0.8, partialCents: -0.5 }, 800);
    expect(g.kind).toBe('inTune');
    expect(g.headline).toBe('IN TUNE');
  });

  it('the readout and the verdict follow the partials estimate, not f0', () => {
    const g = run(initialGuidanceMemory(), { f0Cents: 0.2, partialCents: 2.4 }, 800);
    expect(g.kind).toBe('lower');
    expect(g.cents).toBe(2.4);
    expect(g.f0Cents).toBe(0.2);
    const h = run(initialGuidanceMemory(), { f0Cents: 4, partialCents: 0.3 }, 800);
    expect(h.kind).toBe('inTune');
    expect(h.cents).toBe(0.3);
  });

  it('an unsteady number (SD over 1 s above the limit) keeps its number but gets UNSTEADY and no direction', () => {
    const mem = initialGuidanceMemory();
    let g!: Guidance;
    for (let i = 0; i < 60; i++) {
      const t = 1000 + i * 33;
      const c = -10 + (i % 2 ? 1 : -1) * 4.5; // alternating +-4.5: SD 4.5
      g = computeGuidance(mem, make({ nowMs: t, readingMs: t, f0Cents: 0, partialCents: c }));
    }
    expect(g.kind).toBe('unstable');
    expect(g.reason).toBe('moving');
    expect(g.headline).toBe('UNSTEADY');
    expect(g.cents).not.toBeNull();
    expect(g.arrow).toBeNull();
    expect(g.tone).toBe('muted');
    expect(g.meterCents).toBe(g.cents);
  });

  it('a 1-2 cent wobble (a real unison) still instructs', () => {
    const mem = initialGuidanceMemory();
    let g!: Guidance;
    for (let i = 0; i < 60; i++) {
      const t = 1000 + i * 33;
      g = computeGuidance(mem, make({ nowMs: t, readingMs: t, f0Cents: 1, partialCents: -8 + 1.5 * Math.sin(i / 3) }));
    }
    expect(g.kind).toBe('raise');
  });

  it('the unsteady verdict depends on time, not on the number of readings', () => {
    // The same alternating +-4.5 cent signal sampled every 33 ms and every 200 ms is unsteady in both.
    for (const step of [33, 200]) {
      const mem = initialGuidanceMemory();
      let g!: Guidance;
      for (let t = 1000; t < 4000; t += step) {
        const c = -10 + (Math.round((t - 1000) / step) % 2 ? 1 : -1) * 4.5;
        g = computeGuidance(mem, make({ nowMs: t, readingMs: t, f0Cents: 0, partialCents: c }));
      }
      expect(g.kind, `step ${step}`).toBe('unstable');
    }
  });

  it('after the wobble stops the direction comes back only after the 300 ms hold', () => {
    const mem = initialGuidanceMemory();
    for (let i = 0; i < 40; i++) { const t = 1000 + i * 33; computeGuidance(mem, make({ nowMs: t, readingMs: t, partialCents: -10 + (i % 2 ? 4.5 : -4.5) })); }
    // Steady again; the 1 s window still holds the wobble, so it stays unsteady, then settles.
    const kinds: string[] = [];
    for (let t = 2400; t <= 4500; t += 33) kinds.push(computeGuidance(mem, make({ nowMs: t, readingMs: t, partialCents: -10 })).kind);
    expect(kinds[0]).toBe('unstable');
    expect(kinds[kinds.length - 1]).toBe('raise');
  });

  it('f0 more than 50 cents from the target is the wrong note even when the nearest note matches', () => {
    // Target offset +30 from ET, f0 at ET-30: nearest note is still C4 but 60 cents from the target.
    const t = hzAt(30);
    const g = computeGuidance(initialGuidanceMemory(), make({ targetHz: t, f0Hz: hzAt(-30) }));
    expect(g.kind).toBe('wrongNote');
    expect(g.arrow).toBeNull();
    expect(g.switchToMidi).toBeNull();
    expect(g.headline).toBe('Far from C4');
  });

  it('keeps the in-tune hysteresis: enter 1.5, leave 2.5', () => {
    const mem = initialGuidanceMemory();
    expect(run(mem, { f0Cents: IN_TUNE_ENTER_CENTS + 0.3, partialCents: IN_TUNE_ENTER_CENTS + 0.3 }, 800).kind).toBe('lower');
    const mem2 = initialGuidanceMemory();
    expect(run(mem2, { f0Cents: 1, partialCents: 1 }, 800).kind).toBe('inTune');
    expect(run(mem2, { f0Cents: 2.2, partialCents: 2.2 }, 100, 3000).kind).toBe('inTune');
    expect(run(mem2, { f0Cents: IN_TUNE_LEAVE_CENTS + 0.3, partialCents: IN_TUNE_LEAVE_CENTS + 0.3 }, 100, 4000).kind).toBe('lower');
  });

  it('a moving pitch gives no instruction', () => {
    const mem = initialGuidanceMemory();
    let g!: Guidance;
    for (let i = 0; i < 40; i++) {
      const t = 1000 + i * 33;
      const c = -20 + i * 1.5; // sweeping 1.5 cents per frame
      g = computeGuidance(mem, make({ nowMs: t, readingMs: t, f0Cents: c, partialCents: c, f0Hz: hzAt(c) }));
    }
    expect(g.kind).toBe('unstable');
    expect(g.reason).toBe('moving');
  });

  it('a note change forgets the stability run', () => {
    const mem = initialGuidanceMemory();
    expect(run(mem, {}, 800).kind).toBe('raise');
    const other = midiToEtFreq(C4 + 2);
    const g = computeGuidance(mem, make({ selectedMidi: C4 + 2, targetHz: other, f0Hz: hzAt(-10, other), nowMs: 2000, readingMs: 2000 }));
    expect(g.kind).toBe('unstable');
    expect(g.reason).toBe('settling');
  });

  it('a sudden jump in the partials number interrupts a running instruction at once', () => {
    const mem = initialGuidanceMemory();
    expect(run(mem, {}, 800).kind).toBe('raise');
    expect(computeGuidance(mem, make({ nowMs: 2000, readingMs: 2000, partialCents: 20 })).kind).toBe('unstable');
  });

  it('a short dropout keeps the last guidance, a long one goes silent', () => {
    const mem = initialGuidanceMemory();
    expect(run(mem, {}, 800).kind).toBe('raise');
    const gap = make({ nowMs: 1800 + 33 + DROPOUT_HOLD_MS - 50, f0Hz: null, f0Cents: null, partialCents: null });
    expect(computeGuidance(mem, gap).kind).toBe('raise');
    const longGap = make({ nowMs: 1800 + 33 + DROPOUT_HOLD_MS + 100, f0Hz: null, f0Cents: null, partialCents: null });
    expect(computeGuidance(mem, longGap).kind).toBe('silent');
  });

  it('is idempotent for a repeated input', () => {
    const mem = initialGuidanceMemory();
    run(mem, {}, 800);
    const input = make({ nowMs: 2000, readingMs: 2000 });
    const a = computeGuidance(mem, input);
    const b = computeGuidance(mem, input);
    expect(b).toEqual(a);
  });
});

describe('computeGuidance: the measured series may not be this string', () => {
  it('no direction, no "in tune" and no number while most of the sound is of other strings', () => {
    for (const partialCents of [-36.6, 0.2]) {
      const g = run(initialGuidanceMemory(), { f0Hz: hzAt(0), f0Cents: 0, partialCents, ownShare: MIN_OWN_SHARE - 0.01 }, 1500);
      expect(g).toMatchObject({ kind: 'unconfirmed', reason: 'otherStrings', arrow: null, cents: null, meterCents: null });
    }
    expect(run(initialGuidanceMemory(), { ownShare: MIN_OWN_SHARE }, 800).kind).toBe('raise');
  });

  it('starts settling again once the string is clear', () => {
    const mem = initialGuidanceMemory();
    run(mem, { ownShare: 0.2 }, 1500);
    expect(run(mem, {}, STABLE_MIN_MS - 40, 2600).reason).toBe('settling');
    expect(run(mem, {}, STABLE_MIN_MS + 40, 2600).kind).toBe('raise');
  });

  it('a series nearer to another note gives no direction, also when no raw pitch says which note it is', () => {
    const g = run(initialGuidanceMemory(), { f0Hz: null, f0Cents: null, partialCents: -(WRONG_NOTE_CENTS + 40) }, 800);
    expect(g).toMatchObject({ kind: 'unconfirmed', reason: 'tooFar', arrow: null });
  });
});

describe('computeGuidance: partial estimate missing', () => {
  it('stored partials exist but none found live: no direction (unconfirmed)', () => {
    const g = run(initialGuidanceMemory(), { partialCents: null, partialsExpected: true }, 1000);
    expect(g.kind).toBe('unconfirmed');
    expect(g.reason).toBe('noPartials');
    expect(g.arrow).toBeNull();
    expect(g.tone).toBe('muted');
  });

  it('no stored partials: direction is given, marked "less sure"', () => {
    const g = run(initialGuidanceMemory(), { partialCents: null, partialsExpected: false }, 800);
    expect(g.kind).toBe('raise');
    expect(g.estimates).toBe('f0-only');
    expect(g.detail).toMatch(/less sure/);
  });

  it('no stored partials, too far from the target: no direction', () => {
    const c = -(SINGLE_ESTIMATE_MAX_CENTS + 5);
    const g = run(initialGuidanceMemory(), { partialCents: null, partialsExpected: false, f0Cents: c, f0Hz: hzAt(c) }, 800);
    expect(g.kind).toBe('unconfirmed');
    expect(g.reason).toBe('tooFar');
    expect(g.arrow).toBeNull();
  });

  it('single estimate can say in tune, still marked "less sure"', () => {
    const g = run(initialGuidanceMemory(), { partialCents: null, partialsExpected: false, f0Cents: 0.5, f0Hz: hzAt(0.5) }, 800);
    expect(g.kind).toBe('inTune');
    expect(g.detail).toMatch(/less sure/);
  });
});

describe('hasValidReading', () => {
  it('is true only for a sounding note with a strong enough signal', () => {
    expect(hasValidReading(null)).toBe(false);
    expect(hasValidReading({ kind: 'silent', reason: null })).toBe(false);
    expect(hasValidReading({ kind: 'calibrating', reason: null })).toBe(false);
    expect(hasValidReading({ kind: 'unstable', reason: 'lowConfidence' })).toBe(false);
    expect(hasValidReading({ kind: 'raise', reason: null })).toBe(true);
    expect(hasValidReading({ kind: 'unstable', reason: 'moving' })).toBe(true);
  });
});

it('the note an octave away alone: says so, with no number and no direction', () => {
  const g = run(initialGuidanceMemory(), { octaveHeard: 'above' }, 1500);
  expect(g.reason).toBe('octave');
  expect(g.detail).toContain('an octave above');
  expect([g.arrow, g.cents]).toEqual([null, null]);
});
