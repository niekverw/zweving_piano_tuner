import { describe, it, expect, vi } from 'vitest';
import { renderHook, waitFor } from '@testing-library/react';
import { centsFromTarget, useEnginePitch } from './useEnginePitch';
import type { AudioEngine } from '../audioEngine';
import { midiToEtFreq } from '../../utils/midi';

const SR = 44100;

/** A decaying piano-like note: partials n f0 sqrt(1 + B n^2), fed to the hook the way a ScriptProcessor does. */
function note(f0: number, B: number, seconds: number): Float32Array {
  const x = new Float32Array(Math.floor(seconds * SR));
  for (let n = 1; n <= 12; n++) {
    const f = n * f0 * Math.sqrt(1 + B * n * n);
    for (let i = 0; i < x.length; i++) x[i] += (0.2 / n) * Math.exp(-i / SR / 6) * Math.sin((2 * Math.PI * f * i) / SR);
  }
  return x;
}

function fakeEngine() {
  const processor: { onaudioprocess: ((e: { inputBuffer: { getChannelData: () => Float32Array } }) => void) | null; connect: () => void; disconnect: () => void } =
    { onaudioprocess: null, connect: () => {}, disconnect: () => {} };
  const engine = {
    ctx: { sampleRate: SR, destination: {}, createScriptProcessor: () => processor },
    addNode: () => {},
    removeNode: () => {},
  } as unknown as AudioEngine;
  const feed = (x: Float32Array) => {
    for (let a = 0; a < x.length; a += 4096) processor.onaudioprocess?.({ inputBuffer: { getChannelData: () => x.slice(a, a + 4096) } });
  };
  return { engine, feed, processor };
}

describe('useEnginePitch', () => {
  it('measures the sounding note with the engine estimator and gives its cents from the target', async () => {
    const midi = 60;
    const target = midiToEtFreq(midi);
    const { engine, feed } = fakeEngine();
    const { result } = renderHook(() => useEnginePitch(engine, midi, true));
    expect(result.current).toBeNull();
    // 1.6 s: just more than the 1.5 s from which the estimator takes the median over windows, as it does when tuning.
    feed(note(target * Math.pow(2, 7 / 1200), 4e-4, 1.6));
    await waitFor(() => expect(result.current).not.toBeNull(), { timeout: 8000 });
    expect(Math.abs((centsFromTarget(result.current, target) as number) - 7)).toBeLessThan(0.2);
    expect(result.current!.B).toBeGreaterThan(3e-4);
    expect(result.current!.B).toBeLessThan(5e-4);
  }, 15000);

  it('reads nothing while inactive, without a note, or in silence', () => {
    vi.useFakeTimers();
    const { engine, feed } = fakeEngine();
    const off = renderHook(() => useEnginePitch(engine, 60, false));
    const none = renderHook(() => useEnginePitch(engine, null, true));
    feed(new Float32Array(SR * 2));
    vi.advanceTimersByTime(1000);
    expect(off.result.current).toBeNull();
    expect(none.result.current).toBeNull();
    vi.useRealTimers();
  });

  it('cents from target is null without a reading or a target', () => {
    expect(centsFromTarget(null, 261.6)).toBeNull();
    expect(centsFromTarget({ f0Hz: 261.6 } as never, null)).toBeNull();
  });
});
