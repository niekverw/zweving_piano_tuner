import { useEffect } from 'react';

/**
 * Keeps the screen on while `on`: nobody touches it during tuning, and a phone that locks takes the microphone away. The
 * browser drops the lock when the page is hidden, so it is asked for again on return. Without support (Safari before
 * 16.4) or when refused (battery saver) the screen goes dark as always.
 */
export function useWakeLock(on: boolean): void {
  useEffect(() => {
    if (!on || !('wakeLock' in navigator)) return;
    let lock: WakeLockSentinel | null = null;
    let ended = false;
    const ask = async () => {
      if (document.visibilityState !== 'visible' || (lock && !lock.released)) return;
      try {
        const got = await navigator.wakeLock.request('screen');
        if (ended) void got.release();
        else lock = got;
      } catch { /* refused: nothing to do about it */ }
    };
    void ask();
    document.addEventListener('visibilitychange', ask);
    return () => {
      ended = true;
      document.removeEventListener('visibilitychange', ask);
      void lock?.release();
    };
  }, [on]);
}
