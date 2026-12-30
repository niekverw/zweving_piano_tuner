import { useEffect, useRef, type RefObject } from 'react';

const STEP_MS = 20;
const RMS_SAMPLES = 2048;          // about 46 ms of the newest sound per sample
/** How much loudness history the graphs show. */
export const LOUDNESS_SECONDS = 10;

export interface LoudnessSample { t: number; rms: number }

/**
 * The loudness of the last LOUDNESS_SECONDS, oldest first: the one measurement the loudness graphs draw. Two strings that
 * differ a little make it swell and fade. The app draws that and does not judge it. Starts again when `resetKey` (the note
 * and string) changes.
 */
export function useLoudness(analyser: AnalyserNode | null, resetKey: string): RefObject<LoudnessSample[]> {
  const loudness = useRef<LoudnessSample[]>([]);
  useEffect(() => {
    loudness.current = [];
    if (!analyser) return;
    const buf = new Float32Array(analyser.fftSize);
    const sampler = setInterval(() => {
      if (document.hidden) return;
      analyser.getFloatTimeDomainData(buf);
      let sum = 0;
      for (let i = buf.length - RMS_SAMPLES; i < buf.length; i++) sum += buf[i] * buf[i];
      const now = performance.now();
      const history = loudness.current;
      history.push({ t: now, rms: Math.sqrt(sum / RMS_SAMPLES) });
      while (now - history[0].t > LOUDNESS_SECONDS * 1000) history.shift();
    }, STEP_MS);
    return () => clearInterval(sampler);
  }, [analyser, resetKey]);
  return loudness;
}
