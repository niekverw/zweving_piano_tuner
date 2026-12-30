/**
 * Notices that an open microphone no longer hears: after a phone call, Siri or a locked screen. iOS then mutes the track
 * and puts the AudioContext in "interrupted"; both should come back by themselves but often do not, without an event
 * (WebKit bugs 213853, 208516, 262730, 276016). So its state is read, not only its events, and only while the page can
 * be seen: in the background nothing can be started again. An input that ends in view was most likely unplugged: another
 * one never takes its place by itself.
 */

/** Time to come back by itself, and between looks. */
const GRACE_MS = 1500;

type Watched = Pick<{ ctx: AudioContext; stream: MediaStream }, 'ctx' | 'stream'>;

/** Whether sound can come in now. */
export const hears = ({ ctx, stream }: Watched) => ctx.state === 'running' && stream.getAudioTracks().every((t) => t.readyState === 'live' && !t.muted);

interface Handlers {
  /** Once, when the microphone stays silent although the page is in view. `unplugged`: only the person may start it again. */
  onLost(unplugged: boolean): void;
  /** At each interruption, also a short one or out of sight: what was being recorded has a hole. */
  onBreak?(): void;
}

/** Returns how to stop watching. */
export function watchMicrophone(mic: Watched, { onLost, onBreak }: Handlers): () => void {
  let timer: ReturnType<typeof setTimeout> | undefined;
  const { ctx } = mic;
  const tracks = mic.stream.getAudioTracks();
  const look = () => {
    clearTimeout(timer);
    if (document.visibilityState !== 'visible' || hears(mic)) return;
    // May stay pending for ever (WebKit): nothing waits for it.
    if (ctx.state !== 'running') void ctx.resume().catch(() => {});
    timer = setTimeout(() => {
      if (document.visibilityState !== 'visible' || hears(mic)) return;
      stop();
      onLost(false);
    }, GRACE_MS);
  };
  const muted = () => { onBreak?.(); look(); };
  // Also said when the context starts to run: that is no interruption.
  const changed = () => { if (ctx.state !== 'running') onBreak?.(); look(); };
  const ended = () => {
    onBreak?.();
    // Out of sight a call did it: looked at on return.
    if (document.visibilityState !== 'visible') return;
    stop();
    onLost(true);
  };
  const stop = () => {
    clearTimeout(timer);
    document.removeEventListener('visibilitychange', look);
    window.removeEventListener('pageshow', look);
    ctx.removeEventListener('statechange', changed);
    tracks.forEach((t) => { t.removeEventListener('mute', muted); t.removeEventListener('ended', ended); });
  };
  document.addEventListener('visibilitychange', look);
  window.addEventListener('pageshow', look);
  ctx.addEventListener('statechange', changed);
  tracks.forEach((t) => { t.addEventListener('mute', muted); t.addEventListener('ended', ended); });
  // It may have been taken away while it opened.
  look();
  return stop;
}

/** A second loss this soon after a restart: starting by itself does not help, the person has to press. */
export const RESTART_PAUSE_MS = 10_000;
