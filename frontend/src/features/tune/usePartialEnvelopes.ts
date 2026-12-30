import { useEffect, useRef, useState } from 'react';
import { detectBeatRate, createNsdfScratch } from './beatNsdf';

interface PartialPair {
  lowerHz: number;  // coincident partial of lower note
  upperHz: number;  // coincident partial of upper note
}

export interface EnvelopeHistory {
  lower: Float32Array;      // raw amplitude, circular buffer length HIST_LEN
  upper: Float32Array;
  lowerNorm: Float32Array;  // decay-normalized (÷ slow EMA), centred at 1.0
  upperNorm: Float32Array;
  writeIdx: number;
  attackAge: number;        // frames since last attack (0 = just attacked)
  measuredBeatHz: number | null;  // NSDF-measured beat rate, null if undetectable
}

export const HIST_LEN = 512; // 512 frames ≈ 8.5s at 60fps — enough for 0.12 Hz beats
const BANDWIDTH_HZ = 5; // ±5 Hz around each partial

export function narrowbandAmplitude(
  freqBuf: Float32Array,
  sampleRate: number,
  targetHz: number,
): number {
  const binWidth = sampleRate / (freqBuf.length * 2);
  const center = targetHz / binWidth;
  const halfBins = Math.max(1, Math.round(BANDWIDTH_HZ / binWidth));
  const lo = Math.max(1, Math.round(center - halfBins));
  const hi = Math.min(freqBuf.length - 1, Math.round(center + halfBins));
  let total = 0;
  for (let i = lo; i <= hi; i++) total += Math.pow(10, freqBuf[i] / 20); // dB → linear
  return total;
}

/**
 * For each partial pair, tracks amplitude envelopes and measures beat rates
 * using NSDF with exponential decay normalization.
 */
export function usePartialEnvelopes(
  analyser: AnalyserNode | null,
  pairs: PartialPair[],
  /** The note and string: a change starts the envelopes again. */
  resetKey = '',
): EnvelopeHistory[] {
  const [state, setState] = useState<{ key: string; histories: EnvelopeHistory[] }>({ key: '', histories: [] });
  const pairsKey = `${resetKey}/${pairs.map(p => `${p.lowerHz.toFixed(1)},${p.upperHz.toFixed(1)}`).join('|')}`;

  const rafRef = useRef(0);
  useEffect(() => {
    if (!analyser || pairs.length === 0) return;

    const freqBuf = new Float32Array(analyser.frequencyBinCount);
    const sampleRate = analyser.context.sampleRate;

    const bufs: EnvelopeHistory[] = pairs.map(() => ({
      lower: new Float32Array(HIST_LEN),
      upper: new Float32Array(HIST_LEN),
      lowerNorm: new Float32Array(HIST_LEN).fill(1),
      upperNorm: new Float32Array(HIST_LEN).fill(1),
      writeIdx: 0,
      attackAge: 9999,
      measuredBeatHz: null,
    }));

    const emaLower = pairs.map(() => ({ v: 0 }));
    const emaUpper = pairs.map(() => ({ v: 0 }));
    const EMA_ALPHA = 0.02;

    // Pre-allocated NSDF scratch buffers (one per pair, reused every frame)
    const scratches = pairs.map(() => createNsdfScratch(HIST_LEN));

    // Measured FPS for NSDF lag→Hz conversion
    let lastTs = performance.now();
    let fps = 60;

    // Run NSDF every N frames to amortise cost (it's cheap but no need for 60fps)
    const NSDF_INTERVAL = 10; // ~6× per second at 60fps
    let frameCount = 0;

    function tick() {
      rafRef.current = requestAnimationFrame(tick);
      analyser!.getFloatFrequencyData(freqBuf);

      const now = performance.now();
      const dt = now - lastTs;
      lastTs = now;
      if (dt > 0) fps = fps * 0.95 + (1000 / dt) * 0.05; // EMA of frame rate

      for (let i = 0; i < pairs.length; i++) {
        const { lowerHz, upperHz } = pairs[i];
        const buf = bufs[i];
        const idx = buf.writeIdx % HIST_LEN;

        const rawL = narrowbandAmplitude(freqBuf, sampleRate, lowerHz);
        const rawU = narrowbandAmplitude(freqBuf, sampleRate, upperHz);
        buf.lower[idx] = rawL;
        buf.upper[idx] = rawU;

        if (rawL > emaLower[i].v * 2 || rawU > emaUpper[i].v * 2) {
          emaLower[i].v = rawL;
          emaUpper[i].v = rawU;
          buf.attackAge = 0;
        } else {
          buf.attackAge = Math.min(9999, buf.attackAge + 1);
        }

        emaLower[i].v = emaLower[i].v + EMA_ALPHA * (rawL - emaLower[i].v);
        emaUpper[i].v = emaUpper[i].v + EMA_ALPHA * (rawU - emaUpper[i].v);

        if (buf.attackAge < 60) {
          buf.lowerNorm[idx] = 1;
          buf.upperNorm[idx] = 1;
        } else {
          buf.lowerNorm[idx] = emaLower[i].v > 1e-10 ? Math.min(2, rawL / emaLower[i].v) : 1;
          buf.upperNorm[idx] = emaUpper[i].v > 1e-10 ? Math.min(2, rawU / emaUpper[i].v) : 1;
        }

        buf.writeIdx++;

        // Run NSDF on the lower partial's normalized envelope periodically
        // Use lower partial (louder, better SNR) for beat rate measurement
        if (frameCount % NSDF_INTERVAL === i && buf.attackAge > 90 && buf.writeIdx >= 60) {
          buf.measuredBeatHz = detectBeatRate(
            buf.lowerNorm,
            buf.writeIdx,
            HIST_LEN,
            fps,
            scratches[i],
          );
        }
      }

      frameCount++;
      if (frameCount % 4 === 0) {
        setState({ key: pairsKey, histories: bufs.map(b => ({
          lower: b.lower.slice(),
          upper: b.upper.slice(),
          lowerNorm: b.lowerNorm.slice(),
          upperNorm: b.upperNorm.slice(),
          writeIdx: b.writeIdx,
          attackAge: b.attackAge,
          measuredBeatHz: b.measuredBeatHz,
        })) });
      }
    }

    tick();
    return () => cancelAnimationFrame(rafRef.current);
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [analyser, pairsKey]);

  // Never what was measured for another note or string.
  return state.key === pairsKey ? state.histories : [];
}
