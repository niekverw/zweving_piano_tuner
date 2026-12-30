import { levelFraction } from './loudness';
import React, { useRef, useCallback } from 'react';
import { useCanvas, type CanvasSetup } from '../../shared/useCanvas';
import { useElementSize } from '../../shared/useElementSize';
import { drawScreen } from './screenFrame';
import type { EnvelopeHistory } from './usePartialEnvelopes';
import { HIST_LEN } from './usePartialEnvelopes';

interface Props {
  history: EnvelopeHistory;
  normalized?: boolean;  // if true, draw lowerNorm/upperNorm centred at midline
}

function drawEnvelope(
  ctx: CanvasRenderingContext2D,
  buf: Float32Array,
  writeIdx: number,
  maxVal: number,
  W: number,
  H: number,
  color: string,
  alpha: number,
) {
  ctx.strokeStyle = color;
  ctx.globalAlpha = alpha;
  ctx.lineWidth = 1.5;
  ctx.beginPath();
  for (let i = 0; i < HIST_LEN; i++) {
    // Log scale, 40 dB below the loudest moment, so the sustain is visible after a loud attack.
    const val = levelFraction(buf[(writeIdx + i) % HIST_LEN], maxVal);
    const x = (i / (HIST_LEN - 1)) * W;
    const y = H - val * (H - 2) - 1;
    if (i === 0) ctx.moveTo(x, y);
    else ctx.lineTo(x, y);
  }
  ctx.stroke();
  ctx.globalAlpha = 1;
}

const PartialEnvelopeCanvas: React.FC<Props> = ({ history, normalized = false }) => {
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const { width, height } = useElementSize(canvasRef);   // fills its box

  const setup = useCallback<CanvasSetup>(({ ctx, width: W, height: H, palette }) => {
    drawScreen(ctx, palette, W, H);

    const { lower, upper, lowerNorm, upperNorm, writeIdx } = history;

    if (normalized) {
      // Centre line
      ctx.strokeStyle = palette.line;
      ctx.lineWidth = 1;
      ctx.beginPath();
      ctx.moveTo(0, H / 2);
      ctx.lineTo(W, H / 2);
      ctx.stroke();

      // Normalised buffers: ratio to slow EMA, centred at 1.0.
      // During attack (attackAge < 60) the hook stores 1.0 → flat midline.
      const drawNorm = (buf: Float32Array, color: string, alpha: number) => {
        ctx.strokeStyle = color;
        ctx.globalAlpha = alpha;
        ctx.lineWidth = 1.5;
        ctx.beginPath();
        for (let i = 0; i < HIST_LEN; i++) {
          const val = buf[(writeIdx + i) % HIST_LEN];
          const deviation = Math.max(-1, Math.min(1, (val - 1) * 2));
          const x = (i / (HIST_LEN - 1)) * W;
          const y = H / 2 - deviation * (H / 2 - 2);
          if (i === 0) ctx.moveTo(x, y);
          else ctx.lineTo(x, y);
        }
        ctx.stroke();
        ctx.globalAlpha = 1;
      };

      drawNorm(lowerNorm, palette.ink, 0.85);
      drawNorm(upperNorm, palette.inkSoft, 0.7);
    } else {
      // Raw amplitude — shared max scale
      let maxVal = 1e-10;
      for (let i = 0; i < HIST_LEN; i++) {
        if (lower[i] > maxVal) maxVal = lower[i];
        if (upper[i] > maxVal) maxVal = upper[i];
      }
      drawEnvelope(ctx, lower, writeIdx, maxVal, W, H, palette.ink, 0.85);
      drawEnvelope(ctx, upper, writeIdx, maxVal, W, H, palette.inkSoft, 0.7);
    }
  }, [history, normalized]);
  useCanvas(canvasRef, setup, { width, height });

  return (
    <canvas
      ref={canvasRef}
      className="absolute inset-0 w-full h-full"
    />
  );
};

export default PartialEnvelopeCanvas;
