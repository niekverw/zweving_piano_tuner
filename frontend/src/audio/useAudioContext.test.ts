import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { renderHook, act } from '@testing-library/react';
import { installFakeAudio, stubSuspendedContext, type FakeAudio } from '../test/fakeAudio';
import { useAudioContext } from './useAudioContext';

let audio: FakeAudio;
beforeEach(() => { audio = installFakeAudio(); });
afterEach(() => { audio.restore(); vi.useRealTimers(); });

describe('useAudioContext.open', () => {
  it('resumes the AudioContext after creating it', async () => {
    const { result } = renderHook(() => useAudioContext());
    let r!: Awaited<ReturnType<typeof result.current.open>>;
    await act(async () => { r = await result.current.open(); });
    expect(r.ok).toBe(true);
    expect((audio.contexts[0] as unknown as { resume: ReturnType<typeof vi.fn> }).resume).toHaveBeenCalledTimes(1);
  });

  it('stays suspended: reports a clear error and releases the microphone', async () => {
    stubSuspendedContext();
    const { result } = renderHook(() => useAudioContext());
    let r!: Awaited<ReturnType<typeof result.current.open>>;
    await act(async () => { r = await result.current.open(); });
    expect(r.ok).toBe(false);
    if (!r.ok && !r.cancelled) {
      expect(r.error.kind).toBe('suspended');
      expect(r.error.message).toMatch(/didn’t start listening/);
      expect(r.error.hint).toMatch(/Press Start mic again/);
    } else {
      throw new Error('expected an error result');
    }
    expect(audio.streams[0].tracks[0].stop).toHaveBeenCalled();
    expect(result.current.handle).toBeNull();
  });

  it('does not wait forever when resume() never settles (Safari without a gesture)', async () => {
    vi.useFakeTimers();
    stubSuspendedContext('hangs');
    const { result } = renderHook(() => useAudioContext());
    let r: Awaited<ReturnType<typeof result.current.open>> | undefined;
    await act(async () => {
      const p = result.current.open().then((x) => { r = x; });
      await vi.advanceTimersByTimeAsync(2000);
      await p;
    });
    expect(r?.ok).toBe(false);
  });
});
