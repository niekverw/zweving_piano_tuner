import { useCallback, useEffect, useRef } from 'react';
import type { AudioHandle } from '../../audio/useAudioContext';
import { dbToLinear } from '../../audio/pitchDetection';
import { createOnsetTrigger } from '../../shared/onsetTrigger';

/**
 * Listens on an AudioHandle and reports when the expected key is struck (the decision is in onsetTrigger.ts).
 * Does NOT own a mic stream: the caller passes the handle.
 */

const FFT_SIZE = 4096;          // ~10 Hz/bin at 44100 Hz — covers full piano range
const FRAME_INTERVAL_MS = 33;   // ~30fps

interface UseOnsetDetectorReturn {
  startListening(handle: AudioHandle, expectedHz?: number): void;
  stopListening(): void;
}

export function useOnsetDetector(onOnset?: () => void): UseOnsetDetectorReturn {
  // Keep onOnset in a ref so the interval never captures a stale closure
  const onOnsetRef = useRef(onOnset);
  useEffect(() => {
    onOnsetRef.current = onOnset;
  }, [onOnset]);

  const analyserRef = useRef<AnalyserNode | null>(null);
  const timerRef = useRef<ReturnType<typeof setInterval> | null>(null);
  const firedRef = useRef(false);

  const stopListening = useCallback(() => {
    if (timerRef.current) {
      clearInterval(timerRef.current);
      timerRef.current = null;
    }
    if (analyserRef.current) {
      analyserRef.current.disconnect();
      analyserRef.current = null;
    }
  }, []);

  const startListening = useCallback((handle: AudioHandle, expectedHz?: number) => {
    stopListening();
    firedRef.current = false;

    const analyser = handle.ctx.createAnalyser();
    analyser.fftSize = FFT_SIZE;
    analyserRef.current = analyser;
    handle.source.connect(analyser);

    const trigger = createOnsetTrigger(handle.ctx.sampleRate / FFT_SIZE, expectedHz);

    timerRef.current = setInterval(() => {
      if (!analyserRef.current || firedRef.current) return;
      const magnitudes = new Float32Array(analyserRef.current.frequencyBinCount);
      analyserRef.current.getFloatFrequencyData(magnitudes);
      if (trigger.push(dbToLinear(magnitudes))) {
        firedRef.current = true;
        onOnsetRef.current?.();
      }
    }, FRAME_INTERVAL_MS);
  }, [stopListening]);

  // Cleanup on unmount
  useEffect(() => () => stopListening(), [stopListening]);

  return { startListening, stopListening };
}
