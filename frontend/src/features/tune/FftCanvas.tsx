import React, { useRef, useCallback } from 'react';
import { alpha, canvasFont } from '../../theme';
import { useCanvas, type CanvasSetup } from '../../shared/useCanvas';
import { useElementSize } from '../../shared/useElementSize';
import type { SpectrumSource } from '../../audio/spectrumSource';
import { drawScreen } from './screenFrame';
import { freqToX, xToFreq } from './spectrumScale';

interface FftCanvasProps {
  analyser: SpectrumSource | null;
  /** Where each partial should sit (partial 1 first), e.g. at the current target. Drawn as ticks, never over the peaks. */
  partialsHz?: readonly number[] | null;
  /** A small version: no labels. */
  compact?: boolean;
  /** For a phone: leaves out the numbers that would touch the one before. */
  sparse?: boolean;
  still?: boolean;
}

/** Room under the plot for the frequency labels, as on the scope. */
const LABEL_H = 18;
/** Length of the partial ticks on the top edge. */
const TICK_H = 8;
/** Space kept above the strongest peak for the ticks and their numbers. */
const HEADROOM = 14;
/** Between two numbers when sparse. */
const LABEL_GAP = 4;
const GRID_FREQS = [50, 100, 200, 500, 1000, 2000, 5000];

const FftCanvas: React.FC<FftCanvasProps> = ({ analyser, partialsHz, compact = false, sparse = false, still = false }) => {
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const partialsRef = useRef(partialsHz);
  partialsRef.current = partialsHz;

  const { width, height } = useElementSize(canvasRef);   // fills its box
  const setup = useCallback<CanvasSetup>(({ ctx, width: W, height, palette }) => {
    const H = compact ? height : height - LABEL_H;   // the plot; labels sit below it

    if (!analyser) {
      drawScreen(ctx, palette, W, H);
      return;
    }

    const binCount = analyser.frequencyBinCount;
    const sampleRate = analyser.context.sampleRate;
    const freqBuf = new Float32Array(binCount); // reuse buffer — no GC pressure

    return () => {
      analyser.getFloatFrequencyData(freqBuf);

      ctx.clearRect(0, 0, W, height);
      drawScreen(ctx, palette, W, H);

      // Grid lines
      ctx.strokeStyle = alpha(palette.ink, 0.18);   // dotted graticule
      ctx.lineWidth = 1;
      ctx.setLineDash([1, 3]);
      ctx.font = canvasFont();
      ctx.textBaseline = 'top';
      ctx.fillStyle = palette.inkSoft;
      let free = -Infinity;   // where the next number may start
      for (const f of GRID_FREQS) {
        const x = Math.round(freqToX(f, W));
        if (x < 0 || x > W) continue;
        ctx.beginPath();
        ctx.moveTo(x, 0);
        ctx.lineTo(x, H);
        ctx.stroke();
        if (compact) continue;
        const label = f >= 1000 ? `${f / 1000}k` : String(f);
        const half = ctx.measureText(label).width / 2;
        if (sparse && x - half < free) continue;
        free = x + half + LABEL_GAP;
        ctx.setLineDash([]);
        ctx.textAlign = 'center';
        ctx.fillText(label, x, H + 4);
        ctx.textAlign = 'left';
        ctx.setLineDash([1, 3]);
      }
      ctx.setLineDash([]);

      const nyquist = sampleRate / 2;

      // Find max linear magnitude for normalization (skip DC bin 0)
      let maxLin = 0;
      for (let i = 1; i < binCount; i++) {
        const lin = Math.pow(10, freqBuf[i] / 20);
        if (lin > maxLin) maxLin = lin;
      }
      // Digital silence: there is no strongest peak to scale by, and nothing to draw.
      if (maxLin === 0) return;

      // Pixel-domain rendering: iterate pixels, map back to freq, take max of ±1 bin window
      // This avoids aliasing on log scale and is much cheaper (~W iters vs binCount iters)
      const ys = new Float32Array(W);
      for (let px = 0; px < W; px++) {
        const freq = xToFreq(px, W);
        const bin = Math.min(binCount - 1, Math.round((freq / nyquist) * binCount));
        let v = 0;
        for (let b = Math.max(1, bin - 1); b <= Math.min(binCount - 1, bin + 1); b++) {
          const l = Math.pow(10, freqBuf[b] / 20);
          if (l > v) v = l;
        }
        const db = 20 * Math.log10(Math.max(v, 1e-10) / maxLin);
        ys[px] = H - Math.max(0, (db + 80) / 80) * (H - 4 - HEADROOM) - 2;
      }

      // Where each expected partial sits, and how clearly the spectrum shows it there.
      const marks: { n: number; x: number; color: string; lw: number }[] = [];
      const expected = partialsRef.current;
      const binWidth = nyquist / binCount;
      for (let n = 1; expected && n <= Math.min(10, expected.length); n++) {
        const freq = expected[n - 1];
        if (!(freq >= 20 && freq <= 10000)) continue;
        // Local SNR: peak vs median of a +-3% frequency window
        const binIdx = Math.round(freq / binWidth);
        const bw = Math.max(2, Math.round((freq * 0.03) / binWidth));
        const lo = Math.max(1, binIdx - bw);
        const hi = Math.min(binCount - 1, binIdx + bw);
        let maxPartialLin = 1e-10;
        const windowVals: number[] = [];
        for (let bb = lo; bb <= hi; bb++) {
          const l = Math.pow(10, freqBuf[bb] / 20);
          if (l > maxPartialLin) maxPartialLin = l;
          windowVals.push(l);
        }
        windowVals.sort((p, q) => p - q);
        const medianLin = windowVals[Math.floor(windowVals.length / 2)] || 1e-10;
        const snr = maxPartialLin / medianLin;
        const relAmp = maxPartialLin / maxLin;
        // Neutral levels: strong, present, absent. Green and red are for status, not for data.
        const [color, lw] = snr > 6 && relAmp > 0.05 ? [palette.ink, 1.5] : snr > 3 && relAmp > 0.01 ? [palette.inkSoft, 1] : [alpha(palette.ink, 0.35), 1];
        marks.push({ n, x: freqToX(freq, W), color, lw });
      }

      // Guides first, so they sit behind the spectrum: thin, faint and dashed.
      ctx.strokeStyle = alpha(palette.ink, 0.14);
      ctx.lineWidth = 1;
      ctx.setLineDash([3, 4]);
      for (const m of marks) {
        ctx.beginPath();
        ctx.moveTo(Math.round(m.x) + 0.5, 0);
        ctx.lineTo(Math.round(m.x) + 0.5, H);
        ctx.stroke();
      }
      ctx.setLineDash([]);

      // Fill + stroke in one pass
      ctx.beginPath();
      ctx.moveTo(0, H);
      for (let px = 0; px < W; px++) ctx.lineTo(px, ys[px]);
      ctx.lineTo(W - 1, H);
      ctx.closePath();
      ctx.fillStyle = alpha(palette.ink, 0.12);
      ctx.fill();

      ctx.beginPath();
      ctx.moveTo(0, ys[0]);
      for (let px = 1; px < W; px++) ctx.lineTo(px, ys[px]);
      // The trace in ink.
      ctx.strokeStyle = palette.ink;
      ctx.lineWidth = 1.25;
      ctx.stroke();

      // Ticks on the top edge, with the partial number: short, so they never cover a peak.
      ctx.font = canvasFont();
      ctx.textAlign = 'left';
      ctx.textBaseline = 'top';
      free = -Infinity;
      for (const m of marks) {
        ctx.strokeStyle = m.color;
        ctx.lineWidth = m.lw;
        ctx.beginPath();
        ctx.moveTo(Math.round(m.x) + 0.5, 0);
        ctx.lineTo(Math.round(m.x) + 0.5, TICK_H);
        ctx.stroke();
        if (m.n <= 8 && !compact && !(sparse && m.x + 3 < free)) {
          ctx.fillStyle = palette.inkSoft;
          ctx.fillText(String(m.n), m.x + 3, 1);
          free = m.x + 3 + ctx.measureText(String(m.n)).width + LABEL_GAP;
        }
      }
    };
  }, [analyser, compact, sparse]);
  useCanvas(canvasRef, setup, { width, height, still });

  return (
    <canvas
      ref={canvasRef}
      role="img"
      aria-label="Spectrum of the sound, 50 Hz to 5 kHz, with a tick at each expected partial"
      className="absolute inset-0 w-full h-full"
    />
  );
};

export default FftCanvas;
