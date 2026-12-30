import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { analyserSpectrum, pianoTone, SAMPLE_RATE, FFT_SIZE } from '../test/synth';
import { midiToEtFreq } from '../utils/midi';
import { centsBetween } from '../utils/cents';
import type { AudioEngine } from './audioEngine';
import { PitchDetector, type PitchReading } from './pitchDetector';

const spectrumOf = (midi: number) => analyserSpectrum(pianoTone(midiToEtFreq(midi), 0.0004));
const C4 = spectrumOf(60);
const B3 = spectrumOf(59);
const HUM = analyserSpectrum([{ hz: 50, amp: 0.01 }]);
const QUIET = analyserSpectrum([], 0.0002);
const LOUD = analyserSpectrum([], 0.02);

beforeEach(() => { vi.useFakeTimers(); });
afterEach(() => { vi.useRealTimers(); });

/** What sounds at `t` seconds: spectra with their levels. A struck note dies away. */
type Sound = (t: number) => [Float32Array, number][];
const struck = (note: Float32Array, at = 0): Sound => (t) => (t < at ? [] : [[note, Math.exp((at - t) / 3)]]);
const steady = (sound: Float32Array): Sound => () => [[sound, 1]];
const all = (...sounds: Sound[]): Sound => (t) => sounds.flatMap((s) => s(t));

/** Listens to `sound` with the target C4 (or `midi`); gives the reading at any later second. */
function listen(sound: Sound, midi = 60) {
  const start = performance.now();
  const analyser = {
    frequencyBinCount: FFT_SIZE / 2, disconnect: vi.fn(),
    getFloatFrequencyData(out: Float32Array) {
      const parts = sound((performance.now() - start) / 1000);
      for (let i = 0; i < out.length; i++) out[i] = 20 * Math.log10(parts.reduce((sum, [bins, level]) => sum + bins[i] * level, 0));
    },
  };
  const engine = { ctx: { sampleRate: SAMPLE_RATE, createAnalyser: () => analyser }, addNode: vi.fn(), removeNode: vi.fn(), input: {} };
  const detector = new PitchDetector(engine as unknown as AudioEngine);
  detector.setTargetHz(midiToEtFreq(midi));
  let reading: PitchReading | null = null;
  detector.start((r) => { reading = r; });
  return (t: number) => { vi.advanceTimersByTime(t * 1000 - (performance.now() - start)); return reading!; };
}
const heard = (r: PitchReading, midi: number) => r.f0 !== null && Math.abs(centsBetween(r.f0, midiToEtFreq(midi))) < 5;

describe('calibration ends whatever is sounding, and a note in it is not taken for noise', () => {
  it.each<[string, Sound]>([
    ['a note that sounds already', all(steady(QUIET), struck(C4))],
    ['a note struck at its end', all(steady(QUIET), struck(C4, 2.6))],
    ['a note in a noisy room', all(steady(LOUD), struck(C4))],
  ])('%s', (_, sound) => {
    const at = listen(sound);
    expect(at(2.5).isCalibrating).toBe(true);
    const after = at(3.5);
    expect(after.isCalibrating).toBe(false);
    expect(heard(after, 60)).toBe(true);
  });

  it('another key is heard as itself, so it can still be called wrong', () => {
    expect(heard(listen(all(steady(QUIET), struck(B3)))(3.5), 59)).toBe(true);
  });

  it('a noisy room without a note gives no pitch', () => {
    expect(listen(steady(LOUD))(4)).toMatchObject({ f0: null, isCalibrating: false });
  });

  it('a steady hum beside the target is still left out', () => {
    expect(listen(all(steady(QUIET), steady(HUM)), 31)(4)).toMatchObject({ f0: null, isCalibrating: false });
  });
});
