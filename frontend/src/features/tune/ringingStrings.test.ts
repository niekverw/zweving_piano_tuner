import { describe, expect, it } from 'vitest';
import { measureLive } from '../../audio/enginePitch/liveFit';
import { midiToEtFreq } from '../../utils/midi';
import { computeGuidance, initialGuidanceMemory } from './guidance';

const SR = 44100;
const B3 = 59;
const target = midiToEtFreq(B3);

/** Two seconds of strings ringing together, each in tune, `level` times as loud as a normal stroke. */
function strings(notes: [midi: number, level: number][]): Float32Array {
  const x = new Float32Array(2 * SR);
  for (const [midi, level] of notes) {
    for (let n = 1; n <= 8; n++) {
      const w = (2 * Math.PI * n * midiToEtFreq(midi) * Math.sqrt(1 + 4e-4 * n * n)) / SR;
      for (let i = 0; i < x.length; i++) x[i] += ((0.25 * level) / n) * Math.exp((-i / SR / 3) * Math.sqrt(n)) * Math.sin(w * i);
    }
  }
  return x;
}

/** What the meter says about B3 after a second of this sound; the raw pitch hears B3 in tune. */
function guide(sound: Float32Array) {
  const fit = measureLive(sound, SR, target);
  const mem = initialGuidanceMemory();
  let g = null;
  for (let t = 1000; t <= 2000; t += 100) {
    g = computeGuidance(mem, {
      nowMs: t, micOn: true, calibrating: false, a4: 440, selectedMidi: B3, targetHz: target, f0Hz: target, readingMs: t, confidence: 1, confidenceThreshold: 0.6,
      f0Cents: 0, partialCents: 1200 * Math.log2((fit.f0Hz as number) / target), ownShare: fit.ownShare, octaveHeard: fit.octaveHeard, partialsExpected: true,
    });
  }
  return { fit, g };
}

describe('strings that ring along', () => {
  it('one string: the loudest peaks are its own', () => {
    const { fit, g } = guide(strings([[B3, 1]]));
    expect(fit.ownShare).toBeGreaterThan(0.95);
    expect(g?.kind).toBe('inTune');
  });

  it('another string that rings along softly takes nothing away', () => {
    const { fit, g } = guide(strings([[B3, 1], [64, 0.1]]));
    expect(fit.ownShare).toBeGreaterThan(0.7);
    expect(g?.kind).toBe('inTune');
  });

  it('C4 and D4 as loud as B3: B3 is still read as itself, and gets no direction with the others this loud', () => {
    const { fit, g } = guide(strings([[60, 1], [B3, 1], [62, 1]]));
    expect(Math.abs(1200 * Math.log2((fit.f0Hz as number) / target))).toBeLessThan(2);
    expect(fit.ownShare).toBeLessThan(0.6);
    expect(g?.kind).toBe('unconfirmed');
    expect(g?.arrow).toBeNull();
    expect(g?.cents).toBeNull();
  }, 15000);

  it('C4 and D4 softer: no series with a B that no string has is made of the three (PIT-12)', () => {
    const { fit, g } = guide(strings([[60, 0.1], [B3, 1], [62, 0.1]]));
    expect(fit.B).toBeLessThan(1e-3);
    expect(g?.kind).toBe('inTune');
  }, 15000);
});

describe('only the note an octave away sounds', () => {
  it.each([['above', B3 + 12], ['below', B3 - 12]] as const)('the one %s: no number and no direction', (where, midi) => {
    const { fit, g } = guide(strings([[midi, 1]]));
    expect(fit.octaveHeard).toBe(where);
    expect(g?.reason).toBe('octave');
    expect(g?.arrow).toBeNull();
    expect(g?.cents).toBeNull();
  }, 15000);

  it('one peak of noise at half the pitch is not the note below (PIT-16)', () => {
    const f0 = midiToEtFreq(100);
    const tone = Float32Array.from({ length: 2 * SR }, (_, i) =>
      ([[1, 0.2], [2, 0.06], [0.5, 0.12]].reduce((sum, [n, a]) => sum + a * Math.sin((2 * Math.PI * n * f0 * i) / SR), 0)) * Math.exp(-i / SR / 0.5));
    expect(measureLive(tone, SR, f0).octaveHeard).toBeNull();
  });

  it('the selected note alone, or with a soft octave: not taken for another', () => {
    for (const notes of [[[B3, 1], [B3 + 12, 0.3]], [[B3, 1], [B3 - 12, 0.1]]] as [number, number][][]) {
      expect(guide(strings(notes)).fit.octaveHeard).toBeNull();
    }
  }, 30000);
});
