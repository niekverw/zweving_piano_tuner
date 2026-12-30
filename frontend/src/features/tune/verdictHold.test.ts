import { describe, expect, it } from 'vitest';
import { computeGuidance, initialGuidanceMemory, type GuidanceInput } from './guidance';
import { tuneView, type TuneView } from './tuneView';
import { holdVerdict, PENDING_WORD, VERDICT_DWELL_MS, VERDICT_HOLD_MS, type HeldView, type VerdictHold } from './verdictHold';
import { stringsOf, type Step } from '../../shared/strings';
import { IN_TUNE_ENTER_CENTS, IN_TUNE_LEAVE_CENTS } from './tuneState';
import { midiToEtFreq } from '../../utils/midi';

const C4 = 60;
const target = midiToEtFreq(C4);
const hzAt = (cents: number) => target * 2 ** (cents / 1200);
const [alone] = stringsOf(C4, { singlesEnd: 28, pairsEnd: 44 });

/** A stretch of sound: null cents is silence; `note` is how far the raw pitch is from C4, in cents. */
interface Sound { ms: number; cents: number | null | ((t: number) => number); note?: number; step?: Step }
interface Frame { t: number; raw: TuneView; held: HeldView; state: VerdictHold }

const TICK = 50;

function replay(sounds: Sound[]): Frame[] {
  const mem = initialGuidanceMemory();
  const frames: Frame[] = [];
  let state: VerdictHold | null = null;
  let t = 0;
  for (const sound of sounds) {
    for (const end = t + sound.ms; t < end; t += TICK) {
      const c = typeof sound.cents === 'function' ? sound.cents(t) : sound.cents;
      const input: GuidanceInput = {
        nowMs: t, micOn: true, calibrating: false, a4: 440, selectedMidi: C4, targetHz: target,
        f0Hz: c === null ? null : hzAt(sound.note ?? c), readingMs: t, confidence: 0.9, confidenceThreshold: 0.6,
        f0Cents: c === null ? null : sound.note ?? c, partialCents: c, ownShare: 1, partialsExpected: true,
      };
      const raw = tuneView({ guidance: computeGuidance(mem, input), step: sound.step ?? alone, target: { kind: 'ready', targetHz: target } });
      state = holdVerdict(state, raw, t);
      frames.push({ t, raw, held: state.view, state });
    }
  }
  return frames;
}

const WORDS: Record<string, { field: TuneView['field']; turn: TuneView['turn']; sign?: number }> = {
  RAISE: { field: 'act', turn: 'clockwise', sign: -1 },
  LOWER: { field: 'act', turn: 'anticlockwise', sign: 1 },
  'IN TUNE': { field: 'inTune', turn: null },
};

/** What must hold at every moment: the parts agree with the word, and the timing rules are kept. */
function check(frames: Frame[]) {
  let colourAt = -Infinity;
  frames.forEach(({ t, raw, held }, i) => {
    const where = `at ${t} ms (${held.headline})`;
    // Live parts follow the reading.
    expect([held.cents, held.meterCents, held.marker, held.strobeTurns], where).toEqual([raw.cents, raw.meterCents, raw.marker, raw.strobeTurns]);
    if (held.pending) {
      expect(held, where).toMatchObject({ headline: PENDING_WORD, icon: null, frame: 'none', turn: null, detail: null, switchToMidi: null, bandCents: IN_TUNE_ENTER_CENTS });
    } else {
      expect(held, where).toEqual({ ...raw, pending: false });
      const word = WORDS[held.headline];
      if (word) {
        expect([held.field, held.turn], where).toEqual([word.field, word.turn]);
        if (word.sign) expect(Math.sign(held.cents!), where).toBe(word.sign);
      }
      if (held.headline === 'IN TUNE') {
        expect(held.bandCents, where).toBe(IN_TUNE_LEAVE_CENTS);
        expect(Math.abs(held.cents!), where).toBeLessThanOrEqual(held.bandCents);
      }
    }
    if (i > 0) {
      const before = frames[i - 1].held;
      if (held.field !== before.field) {
        expect(t - colourAt, `colour ${where}`).toBeGreaterThanOrEqual(VERDICT_DWELL_MS);
        expect(held.pending, where).toBe(false);
        colourAt = t;
      }
      // A word appears only after it has been asked for throughout the hold.
      if (before.pending && !held.pending) {
        const asked = frames.filter((f) => f.t >= t - VERDICT_HOLD_MS && f.t <= t);
        expect(new Set(asked.map((f) => `${f.raw.headline}|${f.raw.field}`)).size, where).toBe(1);
      }
      // A word goes the moment the reading stops supporting it.
      if (!held.pending && !before.pending) expect(held.headline, where).toBe(before.headline);
    }
  });
}

const words = (frames: Frame[]) => frames.map((f) => f.held.headline).filter((w, i, a) => w !== a[i - 1]);
const at = (frames: Frame[], t: number) => frames.find((f) => f.t === t)!.held;

describe('verdicts over time', () => {
  it('a string brought up to pitch', () => {
    const frames = replay([
      { ms: 1000, cents: null }, { ms: 2000, cents: -12 }, { ms: 2000, cents: -6 }, { ms: 2000, cents: 0.5 }, { ms: 1500, cents: null },
    ]);
    check(frames);
    expect(words(frames).filter((w) => w !== PENDING_WORD)).toEqual(expect.arrayContaining(['Play C4', 'RAISE', 'IN TUNE']));
    expect(at(frames, 2900)).toMatchObject({ headline: 'RAISE', field: 'act', cents: -12 });
    expect(at(frames, 6900)).toMatchObject({ headline: 'IN TUNE', field: 'inTune', frame: 'solid' });
    expect(frames[frames.length - 1].held).toMatchObject({ headline: 'Play C4', field: 'act', cents: null });
  });

  it('withdraws at once and keeps the colour, then waits for the hold', () => {
    const frames = replay([{ ms: 2000, cents: 0.5 }, { ms: 3000, cents: 10, note: 10 }]);
    check(frames);
    expect(at(frames, 1950)).toMatchObject({ headline: 'IN TUNE', field: 'inTune' });
    expect(at(frames, 2000)).toMatchObject({ headline: PENDING_WORD, field: 'inTune', frame: 'none', cents: 10 });
    expect(frames[frames.length - 1].held).toMatchObject({ headline: 'LOWER', field: 'act' });
  });

  it('a reading hovering at the limit never flashes', () => {
    const frames = replay([{ ms: 12000, cents: (t) => 2 + Math.sin(t / 180) * 1.2 }]);
    check(frames);
    const changes = frames.filter((f, i) => i > 0 && f.held.field !== frames[i - 1].held.field);
    expect(changes.length).toBeLessThanOrEqual(12);
  });

  it('wrong note, silence, unsteady: number, word and arrow stay together', () => {
    const frames = replay([
      { ms: 1500, cents: -10 }, { ms: 1500, cents: -105, note: -105 }, { ms: 1000, cents: null },
      { ms: 2500, cents: (t) => -10 + (t % 100 ? 5 : -5), note: -10 }, { ms: 2500, cents: 10 },
    ]);
    check(frames);
    expect(at(frames, 2500)).toMatchObject({ headline: 'Hearing B3, not C4', switchToMidi: 59, cents: null, field: 'wait' });
    expect(words(frames)).toEqual(expect.arrayContaining(['RAISE', 'UNSTEADY', 'LOWER']));
  });

  it('moving to another string withdraws the word, even when it reads the same', () => {
    const [, , right] = stringsOf(C4, { singlesEnd: 28, pairsEnd: 44 });
    const frames = replay([{ ms: 1500, cents: -10 }, { ms: 1500, cents: -10, step: right }]);
    check(frames);
    expect(at(frames, 1500)).toMatchObject({ headline: PENDING_WORD, turn: null });
    expect(at(frames, 2000).headline).toBe('RAISE');
  });

  it('does not show an instruction on its very first view, and is repeatable', () => {
    const raw = replay([{ ms: 2000, cents: -10 }]).pop()!.raw;
    const first = holdVerdict(null, raw, 0);
    expect(first.view).toMatchObject({ pending: true, field: 'wait', turn: null });
    expect(holdVerdict(first, raw, VERDICT_HOLD_MS - 1).view.pending).toBe(true);
    const shown = holdVerdict(first, raw, VERDICT_HOLD_MS);
    expect(shown.view).toMatchObject({ pending: false, headline: 'RAISE' });
    expect(holdVerdict(shown, raw, VERDICT_HOLD_MS)).toEqual(shown);
  });
});
