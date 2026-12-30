import { describe, expect, it } from 'vitest';
import { createOnsetTrigger } from './onsetTrigger';

const BIN_HZ = 44100 / 4096;
const A_SHARP_0 = 29.14;
const C6 = 1046.5;

/** A quiet spectrum with peaks at the given [Hz, magnitude]. */
function spectrum(...peaks: [number, number][]): Float32Array {
  const s = new Float32Array(2048).fill(1e-6);
  for (const [hz, mag] of peaks) s[Math.round(hz / BIN_HZ)] = mag;
  return s;
}

function armed(expectedHz: number, background = spectrum()) {
  const t = createOnsetTrigger(BIN_HZ, expectedHz);
  for (let i = 0; i < 20; i++) expect(t.push(background)).toBe(false);
  return t;
}

describe('createOnsetTrigger', () => {
  it('hears a bass note whose loudest partial is far above the eighth', () => {
    expect(armed(A_SHARP_0).push(spectrum([15.2 * A_SHARP_0, 0.05]))).toBe(true);
  });
  it('hears a soft treble note under louder low-frequency rumble', () => {
    const rumble: [number, number] = [40, 0.05];
    expect(armed(C6, spectrum(rumble)).push(spectrum(rumble, [C6, 0.01]))).toBe(true);
  });
  it('ignores rumble and thumps below the key', () => {
    expect(armed(C6).push(spectrum([60, 0.5]))).toBe(false);
  });
  it('ignores sound far above a bass key', () => {
    expect(armed(A_SHARP_0).push(spectrum([5000, 0.5]))).toBe(false);
  });
  it('ignores a swell of a note that is still ringing, but hears it struck again', () => {
    const t = armed(C6, spectrum([C6, 0.05]));
    expect(t.push(spectrum([C6, 0.06]))).toBe(false);
    expect(t.push(spectrum([C6, 0.2]))).toBe(true);
  });
  it('does not fire on the first frames, while the analyser fills up', () => {
    const t = createOnsetTrigger(BIN_HZ, C6);
    t.push(spectrum());
    expect(t.push(spectrum([C6, 0.5]))).toBe(false);
  });
});
