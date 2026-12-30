import { describe, expect, it } from 'vitest';
import { computeGuidance, initialGuidanceMemory, type Guidance, type GuidanceInput, type GuidanceKind, type UnsureReason } from './guidance';
import { tuneView, type TuneView, type TuneViewInput } from './tuneView';
import { holdVerdict, type HeldView, type VerdictHold } from './verdictHold';
import { stringsOf } from '../../shared/strings';
import { IN_TUNE_ENTER_CENTS, IN_TUNE_LEAVE_CENTS, SINGLE_ESTIMATE_MAX_CENTS } from './tuneState';
import { midiToEtFreq } from '../../utils/midi';

const C4 = 60;
const target = midiToEtFreq(C4);
const hzAt = (cents: number, base = target) => base * 2 ** (cents / 1200);
const [alone, unison] = stringsOf(C4, { singlesEnd: 28, pairsEnd: 44 });

/** Real guidance after the same input for 800 ms, so these tables follow guidance.ts. */
function guide(over: Partial<GuidanceInput> = {}, wobble = 0): Guidance {
  const mem = initialGuidanceMemory();
  let g!: Guidance;
  for (let t = 1000, i = 0; t <= 1800; t += 33, i++) {
    g = computeGuidance(mem, {
      nowMs: t, micOn: true, calibrating: false, a4: 440, selectedMidi: C4, targetHz: target, f0Hz: hzAt(-10), readingMs: t,
      confidence: 0.9, confidenceThreshold: 0.6, f0Cents: -10, ownShare: 1, partialsExpected: true, ...over,
      partialCents: (over.partialCents === undefined ? -10 : over.partialCents as number | null) === null
        ? null : (over.partialCents ?? -10) + (i % 2 ? wobble : -wobble),
    });
  }
  return g;
}
const near = (cents: number) => guide({ f0Hz: hzAt(cents), f0Cents: cents, partialCents: cents });
const settling = () => computeGuidance(initialGuidanceMemory(), {
  nowMs: 0, micOn: true, calibrating: false, a4: 440, selectedMidi: C4, targetHz: target, f0Hz: target, readingMs: 0,
  confidence: 0.9, confidenceThreshold: 0.6, f0Cents: -10, partialCents: -10, ownShare: 1, partialsExpected: true,
});
const view = (guidance: Guidance | null, over: Partial<TuneViewInput> = {}) =>
  tuneView({ guidance, step: alone, target: { kind: 'ready', targetHz: target }, ...over });

interface Row {
  name: string; g: () => Guidance; kind: GuidanceKind; reason: UnsureReason | null;
  field: TuneView['field']; headline: string; icon: TuneView['icon']; cents: number | null;
  marker: TuneView['marker']; turn: TuneView['turn'];
}
const b3 = hzAt(-105);
const rows: Row[] = [
  { name: 'silent', g: () => guide({ f0Hz: null, f0Cents: null, partialCents: null }), kind: 'silent', reason: null, field: 'act', headline: 'Play C4', icon: null, cents: null, marker: 'none', turn: null },
  { name: 'calibrating', g: () => guide({ calibrating: true }), kind: 'calibrating', reason: null, field: 'wait', headline: 'Calibrating…', icon: 'crossed', cents: null, marker: 'none', turn: null },
  { name: 'wrong note', g: () => guide({ f0Hz: b3, f0Cents: -105 }), kind: 'wrongNote', reason: null, field: 'wait', headline: 'Hearing B3, not C4', icon: 'crossed', cents: null, marker: 'none', turn: null },
  { name: 'weak signal', g: () => guide({ confidence: 0.3 }), kind: 'unstable', reason: 'lowConfidence', field: 'wait', headline: 'Signal too weak', icon: 'jagged', cents: -10, marker: 'dashed', turn: null },
  { name: 'settling', g: settling, kind: 'unstable', reason: 'settling', field: 'wait', headline: 'Listening…', icon: 'jagged', cents: -10, marker: 'dashed', turn: null },
  { name: 'moving', g: () => guide({}, 4.5), kind: 'unstable', reason: 'moving', field: 'wait', headline: 'UNSTEADY', icon: 'jagged', cents: -14.5, marker: 'dashed', turn: null },
  { name: 'no partials', g: () => guide({ partialCents: null }), kind: 'unconfirmed', reason: 'noPartials', field: 'wait', headline: 'Not confirmed', icon: 'jagged', cents: -10, marker: 'dashed', turn: null },
  { name: 'other strings ringing', g: () => guide({ ownShare: 0.3 }), kind: 'unconfirmed', reason: 'otherStrings', field: 'wait', headline: 'Not confirmed', icon: 'jagged', cents: null, marker: 'none', turn: null },
  { name: 'too far for one estimate', g: () => guide({ partialCents: null, partialsExpected: false, f0Cents: -(SINGLE_ESTIMATE_MAX_CENTS + 5), f0Hz: hzAt(-30) }), kind: 'unconfirmed', reason: 'tooFar', field: 'wait', headline: 'Not confirmed', icon: 'jagged', cents: -30, marker: 'dashed', turn: null },
  { name: 'raise', g: () => near(-10), kind: 'raise', reason: null, field: 'act', headline: 'RAISE', icon: 'up', cents: -10, marker: 'solid', turn: 'clockwise' },
  { name: 'lower', g: () => near(10), kind: 'lower', reason: null, field: 'act', headline: 'LOWER', icon: 'down', cents: 10, marker: 'solid', turn: 'anticlockwise' },
  { name: 'in tune', g: () => near(0.5), kind: 'inTune', reason: null, field: 'inTune', headline: 'IN TUNE', icon: 'tick', cents: 0.5, marker: 'solid', turn: null },
];

describe('tuneView: every guidance kind and reason', () => {
  it.each(rows)('$name', (row) => {
    const g = row.g();
    expect([g.kind, g.reason]).toEqual([row.kind, row.reason]);
    for (const step of [alone, unison]) {
      const v = view(g, { step });
      expect(v).toMatchObject({ field: row.field, headline: row.kind === 'inTune' && step === unison ? 'PITCH OK' : row.headline, icon: row.icon, cents: row.cents, marker: row.marker, turn: row.turn });
      expect(v.frame).toBe({ act: 'none', wait: 'dashed', inTune: 'solid' }[row.field]);
      expect(v.bandCents).toBe(row.kind === 'inTune' ? IN_TUNE_LEAVE_CENTS : IN_TUNE_ENTER_CENTS);
      expect(v.numberWeak).toBe(g.tone === 'muted');
      expect(v.strobeTurns !== null).toBe(row.turn !== null);
      if (v.strobeTurns !== null) expect(Math.sign(v.strobeTurns)).toBe(Math.sign(row.cents!));
      expect(v.switchToMidi).toBe(row.kind === 'wrongNote' ? 59 : null);
    }
  });

});

describe('tuneView: unison', () => {
  it('a right pitch is said to be only that, and the beats are left to the ear', () => {
    const v = view(near(0.5), { step: unison });
    expect(v).toMatchObject({ field: 'inTune', headline: 'PITCH OK', detail: 'The app only measures pitch. Do you still hear beats?' });
    expect(view(near(0.5))).toMatchObject({ headline: 'IN TUNE', detail: null });
  });

  it('keeps the one-estimate warning', () => {
    const g = guide({ partialCents: null, partialsExpected: false, f0Cents: 0.5, f0Hz: hzAt(0.5) });
    expect(view(g, { step: unison }).detail).toMatch(/less sure/);
  });
});

describe('tuneView: the live fit\'s margin', () => {
  it.each([
    [-10, 4, 'RAISE', 'clockwise'], 
    [5, 4, 'TOO CLOSE TO CALL', null], [-5.5, 4, 'TOO CLOSE TO CALL', null], 
    [5.6, 4, 'LOWER', 'anticlockwise'],
  ] as const)('estimated, %d¢ with ±%d', (cents, marginCents, headline, turn) => {
    const v = view(near(cents), { fit: { estimated: true, marginCents }, step: unison });
    expect(v).toMatchObject({ headline, turn, cents, marginCents, marginText: '± 4', estimated: true });
    expect(v.strobeTurns !== null).toBe(turn !== null);
    if (turn === null) expect(v).toMatchObject({ field: 'wait', frame: 'dashed', icon: 'crossed', bandCents: IN_TUNE_ENTER_CENTS });
  });

  it('a measured note shows ± from 1 cent, says when it is unknown, and keeps its direction', () => {
    const at = (marginCents: number | null) => view(near(-3), { fit: { estimated: false, marginCents } });
    expect(at(4)).toMatchObject({ headline: 'RAISE', marginText: '± 4', estimated: false, detail: null });
    expect(at(0.4)).toMatchObject({ marginText: null });
    expect(at(null)).toMatchObject({ marginText: '± unknown' });
    expect(view(near(-3))).toMatchObject({ marginText: null });
  });

  it('an estimate without a margin keeps the direction and says that a typical stiffness was used', () => {
    const v = view(near(-10), { fit: { estimated: true, marginCents: null } });
    expect(v).toMatchObject({ headline: 'RAISE', turn: 'clockwise', estimated: true, marginText: '± unknown' });
    expect(v.detail).toBe('This is an estimate, based on a typical stiffness. Check by ear.');
  });
});

/**
 * One tuning session replayed: the pin is turned from 9 cents flat into tune on a unison step. At every frame the
 * field, word, number, pointer, band and pin arrow (all of the held view) must tell the same thing.
 */
describe('tuneView with holdVerdict: a replayed session', () => {
  it('never shows an arrow, colour or band that the reading does not support', () => {
    const mem = initialGuidanceMemory();
    let hold: VerdictHold | null = null;
    const seen: string[] = [];
    for (let t = 0; t <= 9000; t += 33) {
      const sounding = t >= 300 && t < 7600;
      const cents = t < 2500 ? -9 : t < 3500 ? -9 + ((t - 2500) / 1000) * 8.6 : -0.4;
      const g = computeGuidance(mem, {
        nowMs: t, micOn: true, calibrating: false, a4: 440, selectedMidi: C4, targetHz: target, readingMs: t, confidence: 0.9,
        confidenceThreshold: 0.6, ownShare: 1, partialsExpected: true,
        f0Hz: sounding ? hzAt(cents) : null, f0Cents: sounding ? cents : null, partialCents: sounding ? cents : null,
      });
      const now = view(g, { step: unison });
      hold = holdVerdict(hold, now, t);
      const v: HeldView = hold.view;
      if (seen[seen.length - 1] !== v.headline) seen.push(v.headline);

      if (v.turn) {
        expect(v.field).toBe('act');
        expect(Math.sign(v.cents!)).toBe(v.turn === 'clockwise' ? -1 : 1);
        expect(v.icon).toBe(v.turn === 'clockwise' ? 'up' : 'down');
        expect(v.headline).toBe(v.turn === 'clockwise' ? 'RAISE' : 'LOWER');
      }
      if (v.headline === 'PITCH OK') {
        expect(v).toMatchObject({ field: 'inTune', frame: 'solid', icon: 'tick', turn: null });
        expect(Math.abs(v.meterCents!)).toBeLessThanOrEqual(v.bandCents);
      }
      if (v.pending) expect(v).toMatchObject({ turn: null, icon: null, frame: 'none' });
      expect(v.cents).toBe(now.cents);
      expect(v.meterCents).toBe(now.meterCents);
    }
    expect(seen.filter((w) => w !== '…')).toEqual(['Play C4', 'RAISE', 'PITCH OK', 'Play C4']);
  });
});

describe('tuneView: no target', () => {
  it.each([
    [{ kind: 'none' } as const, 'No target', 'NO TARGET FOR THIS NOTE'],
    [{ kind: 'pending' } as const, 'Loading…', 'NO TARGET YET'],
  ])('%o', (t, headline, meterMessage) => {
    for (const g of [null, near(-10)]) {
      expect(view(g, { target: t })).toMatchObject({ field: 'wait', headline, meterMessage, cents: null, turn: null, marker: 'none' });
    }
  });
});
