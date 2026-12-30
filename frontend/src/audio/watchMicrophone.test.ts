import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { watchMicrophone } from './watchMicrophone';

/** An event target with the few fields that are read. */
const target = <T extends object>(fields: T) => Object.assign(new EventTarget(), fields);

function open(muted = false) {
  const ctx = target({ state: 'running', resume: vi.fn(() => new Promise<void>(() => {})) });
  const track = target({ readyState: 'live', muted });
  const lost = vi.fn();
  const stop = watchMicrophone({ ctx, stream: { getAudioTracks: () => [track] } } as never, { onLost: lost });
  return { ctx, track, lost, stop };
}
const visibility = (state: string) => {
  vi.spyOn(document, 'visibilityState', 'get').mockReturnValue(state as DocumentVisibilityState);
  document.dispatchEvent(new Event('visibilitychange'));
};

describe('watchMicrophone', () => {
  beforeEach(() => { vi.useFakeTimers(); });
  afterEach(() => { vi.useRealTimers(); vi.restoreAllMocks(); });

  it('waits while the page is hidden, then resumes and lets a microphone that comes back be', () => {
    const { ctx, track, lost } = open();
    visibility('hidden');
    Object.assign(ctx, { state: 'interrupted' });
    Object.assign(track, { muted: true });
    ctx.dispatchEvent(new Event('statechange'));
    vi.advanceTimersByTime(60_000);
    expect(ctx.resume).not.toHaveBeenCalled();
    visibility('visible');
    expect(ctx.resume).toHaveBeenCalled();
    Object.assign(ctx, { state: 'running' });
    Object.assign(track, { muted: false });
    vi.advanceTimersByTime(5000);
    expect(lost).not.toHaveBeenCalled();
  });

  it('says once that it is lost when the context stays interrupted or the track stays muted', () => {
    for (const [what, fields] of [['ctx', { state: 'interrupted' }], ['track', { muted: true }], ['track', { readyState: 'ended' }]] as const) {
      const mic = open();
      Object.assign(mic[what], fields);
      visibility('visible');
      vi.advanceTimersByTime(5000);
      visibility('visible');
      vi.advanceTimersByTime(5000);
      expect(mic.lost).toHaveBeenCalledTimes(1);
      expect(mic.lost).toHaveBeenCalledWith(false);
    }
  });

  it('notices what was taken away while it opened, and an input that ends in view, which is not started again', () => {
    const taken = open(true);
    vi.advanceTimersByTime(5000);
    expect(taken.lost).toHaveBeenCalledWith(false);
    const { track, lost } = open();
    Object.assign(track, { readyState: 'ended' });
    track.dispatchEvent(new Event('ended'));
    vi.advanceTimersByTime(5000);
    expect(lost.mock.calls).toEqual([[true]]);
  });
});
