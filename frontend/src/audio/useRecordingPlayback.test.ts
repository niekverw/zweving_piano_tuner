import { act, renderHook } from '@testing-library/react';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import type { Session } from '../types';
import { useSessionStore } from '../stores/session';
import { useRecordingPlayback } from './useRecordingPlayback';

const engines = vi.hoisted(() => ({ made: [] as { dispose: ReturnType<typeof vi.fn> }[] }));
vi.mock('./audioEngine', () => ({
  AudioEngine: { createFromElement: () => { const e = { dispose: vi.fn() }; engines.made.push(e); return e; } },
}));

/** An <audio> whose play() is still starting until the test, or pause(), settles it, as in a browser. */
class FakeAudio {
  static all: FakeAudio[] = [];
  src = ''; crossOrigin = ''; onended: (() => void) | null = null;
  resolve!: () => void; reject!: (e: Error) => void;
  started = new Promise<void>((resolve, reject) => { this.resolve = resolve; this.reject = reject; });
  constructor() { FakeAudio.all.push(this); this.started.catch(() => {}); }
  play() { return this.started; }
  pause() { this.reject(new DOMException('The play() request was interrupted', 'AbortError')); }
}

beforeEach(() => {
  FakeAudio.all = []; engines.made.length = 0;
  vi.stubGlobal('Audio', FakeAudio);
  useSessionStore.setState({ currentSession: { id: 3 } as Session, recordingVersions: { 60: 'v1', 62: 'v1' }, failure: null, isPlaying: false });
});
afterEach(() => { vi.unstubAllGlobals(); });

it('a second note takes over from one that is still starting, without an error', async () => {
  const { result } = renderHook(() => useRecordingPlayback());
  await act(async () => { void result.current.play(60); void result.current.play(62); });
  await act(async () => { FakeAudio.all[1].resolve(); });
  expect(result.current.isPlaying).toBe(true);
  expect(result.current.playbackEngine).toBe(engines.made[1]);
  expect(engines.made[0].dispose).toHaveBeenCalled();
  expect(useSessionStore.getState().failure).toBeNull();
  act(() => result.current.stop());
});

it('a recording that cannot be played is reported and leaves nothing open', async () => {
  const { result } = renderHook(() => useRecordingPlayback());
  await act(async () => { const p = result.current.play(60); FakeAudio.all[0].reject(new Error('no source')); await p; });
  expect(result.current.isPlaying).toBe(false);
  expect(engines.made[0].dispose).toHaveBeenCalled();
  expect(useSessionStore.getState().failure?.title).toContain('no source');
});
