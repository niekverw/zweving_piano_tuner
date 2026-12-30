import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { renderHook, act } from '@testing-library/react';
import { installFakeAudio, type FakeAudio } from '../test/fakeAudio';
import { useAudioRecorder, countClipped } from './useAudioRecorder';
import type { AudioHandle } from './useAudioContext';

// Keep the real encoder, and also hand the tests the samples that went into it.
vi.mock('./encodeWAV', async (importOriginal) => {
  const real = await importOriginal<typeof import('./encodeWAV')>();
  return { ...real, encodeWAV: (samples: Float32Array, rate: number) => Object.assign(real.encodeWAV(samples, rate), { samples }) };
});

let audio: FakeAudio;
let handle: AudioHandle;
beforeEach(() => {
  vi.useFakeTimers();
  audio = installFakeAudio();
  const ctx = new AudioContext();
  handle = { ctx, source: ctx.createMediaStreamSource({} as MediaStream), stream: audio.newStream() as unknown as MediaStream };
});
afterEach(() => { audio.restore(); vi.useRealTimers(); });

describe('useAudioRecorder', () => {
  it('delivers a take carrying the piano and note captured at start', () => {
    const onTake = vi.fn();
    const { result } = renderHook(() => useAudioRecorder({ onTake }));
    act(() => result.current.start(handle, { sessionId: 4, midi: 55 }, 1000));
    act(() => audio.feed(3));
    act(() => { vi.advanceTimersByTime(1000); });
    expect(onTake).toHaveBeenCalledTimes(1);
    expect(onTake.mock.calls[0][0]).toMatchObject({ sessionId: 4, midi: 55 });
    expect(onTake.mock.calls[0][0].blob).toBeInstanceOf(Blob);
  });

  it('cancel() clears the timer, disconnects the processor and discards samples', () => {
    const onTake = vi.fn();
    const { result } = renderHook(() => useAudioRecorder({ onTake }));
    act(() => result.current.start(handle, { sessionId: 1, midi: 60 }, 1000));
    act(() => audio.feed(3));
    act(() => result.current.cancel());
    expect(audio.processors[0].disconnect).toHaveBeenCalled();
    expect(audio.processors[0].onaudioprocess).toBeNull();
    act(() => { vi.advanceTimersByTime(5000); });
    act(() => result.current.stop());
    expect(onTake).not.toHaveBeenCalled();
  });

  it('a cancelled recording cannot leak into the next one', () => {
    const onTake = vi.fn();
    const onError = vi.fn();
    const { result } = renderHook(() => useAudioRecorder({ onTake, onError }));
    act(() => result.current.start(handle, { sessionId: 1, midi: 60 }, 1000));
    act(() => audio.feed(5));
    act(() => result.current.cancel());
    act(() => result.current.start(handle, { sessionId: 1, midi: 61 }, 1000));
    act(() => { vi.advanceTimersByTime(1000); }); // second recording got no audio
    expect(onTake).not.toHaveBeenCalled();
    expect(onError).toHaveBeenCalledWith(expect.stringMatching(/too short/i));
  });

  it('reports a recording with no audio instead of producing a take', () => {
    const onTake = vi.fn();
    const onError = vi.fn();
    const { result } = renderHook(() => useAudioRecorder({ onTake, onError }));
    act(() => result.current.start(handle, { sessionId: 1, midi: 60 }, 500));
    act(() => { vi.advanceTimersByTime(500); });
    expect(onTake).not.toHaveBeenCalled();
    expect(onError).toHaveBeenCalled();
  });

  it('discards the recording on unmount', () => {
    const onTake = vi.fn();
    const { result, unmount } = renderHook(() => useAudioRecorder({ onTake }));
    act(() => result.current.start(handle, { sessionId: 1, midi: 60 }, 1000));
    act(() => audio.feed(3));
    unmount();
    act(() => { vi.advanceTimersByTime(5000); });
    expect(onTake).not.toHaveBeenCalled();
  });
});

describe('lead-in before the attack', () => {
  const seconds = (chunks: number) => (chunks * 4096) / 44100;

  const samplesOf = (blob: Blob) => (blob as Blob & { samples: Float32Array }).samples;
  async function wavSamples(blob: Blob): Promise<number> {
    return samplesOf(blob).length;
  }

  it('includes about 400 ms of sound heard before the take started, for the same note', async () => {
    const onTake = vi.fn();
    const { result } = renderHook(() => useAudioRecorder({ onTake }));
    act(() => result.current.arm(handle, { sessionId: 1, midi: 60 }));
    act(() => audio.feed(10, 0.01)); // 0.93 s of room sound while waiting
    act(() => result.current.start(handle, { sessionId: 1, midi: 60 }, 1000));
    act(() => audio.feed(2, 0.2));
    act(() => { vi.advanceTimersByTime(1000); });
    const n = await wavSamples(onTake.mock.calls[0][0].blob);
    const lead = n - 2 * 4096;
    expect(lead / 44100).toBeGreaterThanOrEqual(0.39);
    expect(lead / 44100).toBeLessThanOrEqual(0.4 + seconds(0) + 0.001);
  });

  it('never includes sound heard while another note was selected', async () => {
    const onTake = vi.fn();
    const { result } = renderHook(() => useAudioRecorder({ onTake }));
    act(() => result.current.arm(handle, { sessionId: 1, midi: 60 }));
    act(() => audio.feed(10, 0.5)); // the previous note, loud
    act(() => result.current.arm(handle, { sessionId: 1, midi: 61 })); // key switch: buffer starts empty
    act(() => audio.feed(1, 0.01));
    act(() => result.current.start(handle, { sessionId: 1, midi: 61 }, 1000));
    act(() => audio.feed(2, 0.2));
    act(() => { vi.advanceTimersByTime(1000); });
    const buf = samplesOf(onTake.mock.calls[0][0].blob);
    expect(buf.length).toBe(3 * 4096); // 1 chunk of lead-in + 2 recorded; nothing from the old note
    expect(Math.max(...Array.from(buf.slice(0, 4096)).map(Math.abs))).toBeLessThan(0.05);
  });

  it('uses no lead-in when the buffer belongs to a different piano or note', async () => {
    const onTake = vi.fn();
    const { result } = renderHook(() => useAudioRecorder({ onTake }));
    act(() => result.current.arm(handle, { sessionId: 1, midi: 60 }));
    act(() => audio.feed(10, 0.01));
    act(() => result.current.start(handle, { sessionId: 2, midi: 60 }, 1000));
    act(() => audio.feed(2));
    act(() => { vi.advanceTimersByTime(1000); });
    expect(await wavSamples(onTake.mock.calls[0][0].blob)).toBe(2 * 4096);
    expect(onTake.mock.calls[0][0]).toMatchObject({ sessionId: 2, midi: 60 });
  });

  it('listens again for the same note after a take, starting from an empty buffer', async () => {
    const onTake = vi.fn();
    const { result } = renderHook(() => useAudioRecorder({ onTake }));
    act(() => result.current.arm(handle, { sessionId: 1, midi: 60 }));
    act(() => audio.feed(10, 0.01));
    act(() => result.current.start(handle, { sessionId: 1, midi: 60 }, 500));
    act(() => audio.feed(2, 0.3));
    act(() => { vi.advanceTimersByTime(500); });
    act(() => audio.feed(1, 0.01));
    act(() => result.current.start(handle, { sessionId: 1, midi: 60 }, 500));
    act(() => audio.feed(2, 0.3));
    act(() => { vi.advanceTimersByTime(500); });
    expect(await wavSamples(onTake.mock.calls[1][0].blob)).toBe(3 * 4096);
  });

  it('disarm drops the buffer', async () => {
    const onTake = vi.fn();
    const { result } = renderHook(() => useAudioRecorder({ onTake }));
    act(() => result.current.arm(handle, { sessionId: 1, midi: 60 }));
    act(() => audio.feed(5, 0.01));
    act(() => result.current.disarm());
    act(() => result.current.start(handle, { sessionId: 1, midi: 60 }, 500));
    act(() => audio.feed(2));
    act(() => { vi.advanceTimersByTime(500); });
    expect(await wavSamples(onTake.mock.calls[0][0].blob)).toBe(2 * 4096);
  });
});

describe('clipping', () => {
  it('counts samples at full scale', () => {
    expect(countClipped(new Float32Array([0, 1, -1, 0.9995, 0.5]))).toBe(3);
  });

  it('refuses a clipped take and says to turn the input down', () => {
    const onTake = vi.fn();
    const onError = vi.fn();
    const { result } = renderHook(() => useAudioRecorder({ onTake, onError }));
    act(() => result.current.start(handle, { sessionId: 1, midi: 60 }, 500));
    act(() => audio.feed(2, 1));
    act(() => { vi.advanceTimersByTime(500); });
    expect(onTake).not.toHaveBeenCalled();
    expect(onError).toHaveBeenCalledWith('Too loud: turn the input down and record again.');
  });

  it('accepts a loud but unclipped take', () => {
    const onTake = vi.fn();
    const { result } = renderHook(() => useAudioRecorder({ onTake }));
    act(() => result.current.start(handle, { sessionId: 1, midi: 60 }, 500));
    act(() => audio.feed(2, 0.95));
    act(() => { vi.advanceTimersByTime(500); });
    expect(onTake).toHaveBeenCalledTimes(1);
  });
});
