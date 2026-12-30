import { useCallback, useEffect, useRef, useState } from 'react';
import { AudioEngine } from './audioEngine';
import { classifyMicError, formatMicError, micError } from './mic';
import { RESTART_PAUSE_MS, watchMicrophone } from './watchMicrophone';

interface UseAudioEngineReturn {
  isRunning: boolean;
  /** Asked for and not there yet. */
  isStarting: boolean;
  engine: AudioEngine | null;
  start(): Promise<void>;
  stop(): void;
  error: string | null;
}

export function useAudioEngine(): UseAudioEngineReturn {
  const [engine, setEngine] = useState<AudioEngine | null>(null);
  const [isStarting, setIsStarting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  // Bumped by start() and stop(); a late AudioEngine.create() result is only kept if still current.
  const seqRef = useRef(0);

  const open = useCallback(async () => {
    setError(null);
    setIsStarting(true);
    const seq = ++seqRef.current;
    try {
      const e = await AudioEngine.create();
      if (seq !== seqRef.current) {
        e.dispose();
        return;
      }
      setEngine(e);
      setIsStarting(false);
    } catch (e) {
      if (seq !== seqRef.current) return;
      setIsStarting(false);
      setError(formatMicError(classifyMicError(e)));
    }
  }, []);
  const start = useCallback(async () => { if (!engine) await open(); }, [engine, open]);

  const stop = useCallback(() => {
    seqRef.current += 1;
    engine?.dispose();
    setEngine(null);
    setIsStarting(false);
  }, [engine]);

  useEffect(() => () => { engine?.dispose(); }, [engine]);

  // After a call or a locked screen: start again by itself, once; after that the person has to press.
  const restartedAt = useRef(-Infinity);
  useEffect(() => {
    if (!engine?.stream) return;
    return watchMicrophone({ ctx: engine.ctx, stream: engine.stream }, { onLost: (unplugged) => {
      stop();
      if (unplugged || performance.now() - restartedAt.current < RESTART_PAUSE_MS) { setError(formatMicError(micError('interrupted'))); return; }
      restartedAt.current = performance.now();
      void open();
    } });
  }, [engine, stop, open]);
  useEffect(() => () => { seqRef.current += 1; }, []);

  return { isRunning: engine !== null, isStarting, engine, start, stop, error };
}
