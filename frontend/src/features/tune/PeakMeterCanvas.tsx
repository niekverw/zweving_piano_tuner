import React, { useRef, useEffect, useCallback } from 'react';
import { alpha, canvasFont } from '../../theme';
import { useCanvas, type CanvasSetup } from '../../shared/useCanvas';
import { centsToHz, signedCents } from '../../utils/cents';
import type { SpectrumSource } from '../../audio/spectrumSource';
import { drawScreen, frameScreen } from './screenFrame';
import { useElementSize } from '../../shared/useElementSize';

interface PeakMeterCanvasProps {
  analyser: SpectrumSource | null;
  targetHz: number | null;        // centre frequency (tuning target)
  liveCents: number | null;       // the meter's reading; null hides it
  partialCents: number | null;    // the engine fit's number, drawn behind it
  inTune: boolean;                // the field says in tune
  muted?: boolean;                // the reading must not be acted on: grey
  compact?: boolean;              // a small version: no labels
  still?: boolean;
}

// Canvas spans ±RANGE cents around targetHz
const RANGE = 110;
/** The dashed lines either side of the target. */
const GUIDE_CENTS = 10;
/** The solid lines where the neighbouring notes lie. */
const SEMITONE_CENTS = 100;

function centsToX(cents: number, W: number): number {
  return ((cents + RANGE) / (RANGE * 2)) * W;
}

function vline(ctx: CanvasRenderingContext2D, x: number, H: number) {
  ctx.beginPath();
  ctx.moveTo(x, 0);
  ctx.lineTo(x, H);
  ctx.stroke();
}

const PeakMeterCanvas: React.FC<PeakMeterCanvasProps> = ({
  analyser,
  targetHz,
  liveCents,
  partialCents,
  inTune,
  muted = false,
  compact = false,
  still = false,
}) => {
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const { width, height } = useElementSize(canvasRef);   // fills its box

  const latest = useRef({ analyser, targetHz, liveCents, partialCents, inTune, muted });
  useEffect(() => { latest.current = { analyser, targetHz, liveCents, partialCents, inTune, muted }; });

  const setup = useCallback<CanvasSetup>(({ ctx, width: W, height: H, palette }) => () => {
    const { analyser: a, targetHz: tHz, liveCents: live, partialCents: partial, ...state } = latest.current;

    drawScreen(ctx, palette, W, H);

    // Spectrum waveform zoomed to ±RANGE cents around targetHz
    if (a && tHz !== null && tHz > 0) {
      const binCount = a.frequencyBinCount;
      const sampleRate = a.context.sampleRate;
      const nyquist = sampleRate / 2;
      const binWidth = nyquist / binCount;
      const loBin = Math.max(1, Math.floor(centsToHz(tHz, -RANGE) / binWidth));
      const hiBin = Math.min(binCount - 1, Math.ceil(centsToHz(tHz, RANGE) / binWidth));

      const freqBuf = new Float32Array(binCount);
      a.getFloatFrequencyData(freqBuf);

      let maxDb = -120;
      for (let b = loBin; b <= hiBin; b++) if (freqBuf[b] > maxDb) maxDb = freqBuf[b];
      maxDb = Math.max(maxDb, -20); // floor so canvas isn't empty when quiet

      const ys = new Float32Array(W);
      for (let px = 0; px < W; px++) {
        const hz = centsToHz(tHz, (px / W) * (RANGE * 2) - RANGE);
        const bin = Math.min(binCount - 1, Math.round(hz / binWidth));
        let dbVal = -120;
        for (let b = Math.max(1, bin - 1); b <= Math.min(binCount - 1, bin + 1); b++) {
          if (freqBuf[b] > dbVal) dbVal = freqBuf[b];
        }
        const norm = Math.max(0, (dbVal - (maxDb - 60)) / 60);
        ys[px] = H - norm * (H - 4) - 2;
      }

      ctx.beginPath();
      ctx.moveTo(0, H);
      for (let px = 0; px < W; px++) ctx.lineTo(px, ys[px]);
      ctx.lineTo(W - 1, H);
      ctx.closePath();
      ctx.fillStyle = alpha(palette.inkSoft, 0.35);
      ctx.fill();

      ctx.beginPath();
      ctx.moveTo(0, ys[0]);
      for (let px = 1; px < W; px++) ctx.lineTo(px, ys[px]);
      ctx.strokeStyle = alpha(palette.inkSoft, 0.7);
      ctx.lineWidth = 1;
      ctx.stroke();
    }

    frameScreen(ctx, palette, W, H);

    // The neighbouring notes
    ctx.strokeStyle = palette.inkSoft;
    ctx.lineWidth = 1;
    ctx.globalAlpha = 0.4;
    vline(ctx, centsToX(-SEMITONE_CENTS, W), H);
    vline(ctx, centsToX(SEMITONE_CENTS, W), H);
    ctx.globalAlpha = 1;

    // The dashed guide lines
    ctx.strokeStyle = palette.line;
    ctx.lineWidth = 1;
    ctx.setLineDash([3, 3]);
    vline(ctx, centsToX(-GUIDE_CENTS, W), H);
    vline(ctx, centsToX(GUIDE_CENTS, W), H);
    ctx.setLineDash([]);

    // 0 ¢ centre line
    ctx.strokeStyle = palette.ink;
    ctx.lineWidth = 2;
    ctx.globalAlpha = 0.5;
    vline(ctx, centsToX(0, W), H);
    ctx.globalAlpha = 1;

    if (!compact) {
      ctx.font = canvasFont();
      ctx.fillStyle = palette.inkSoft;
      ctx.textAlign = 'left'; ctx.fillText(signedCents(-SEMITONE_CENTS, 0), 2, H - 2);
      ctx.textAlign = 'center'; ctx.fillText('0', centsToX(0, W), H - 2);
      ctx.textAlign = 'right'; ctx.fillText(signedCents(SEMITONE_CENTS, 0), W - 2, H - 2);
      ctx.textAlign = 'left';
    }

    // The engine fit
    if (partial !== null) {
      const x = centsToX(Math.max(-RANGE, Math.min(RANGE, partial)), W);
      ctx.strokeStyle = palette.ink;
      ctx.lineWidth = 3;
      ctx.globalAlpha = 0.7;
      vline(ctx, x, H);
      ctx.globalAlpha = 1;
    }

    // Live f0 marker (neutral, green when in tune, grey when muted)
    if (live !== null) {
      const x = centsToX(Math.max(-RANGE, Math.min(RANGE, live)), W);
      ctx.strokeStyle = state.muted ? palette.inkSoft : state.inTune ? palette.fieldGood : palette.ink;
      ctx.lineWidth = 4;
      vline(ctx, x, H);
    }
  }, [compact]);
  useCanvas(canvasRef, setup, { width, height, still });

  return (
    <canvas
      ref={canvasRef}
      role="img"
      aria-label="Peak meter: the spectrum within 110 cents of the target, with a marker at the pitch heard"
      className="absolute inset-0 w-full h-full"
    />
  );
};

export default PeakMeterCanvas;
