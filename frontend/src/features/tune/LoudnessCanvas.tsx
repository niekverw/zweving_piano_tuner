import React, { useRef, useCallback, type RefObject } from 'react';
import { alpha, canvasFont } from '../../theme';
import { useCanvas, type CanvasSetup } from '../../shared/useCanvas';
import { useElementSize } from '../../shared/useElementSize';
import { levelFraction, LEVEL_RANGE_DB } from './loudness';
import { drawScreen } from './screenFrame';
import { LOUDNESS_SECONDS, type LoudnessSample } from './useLoudness';

interface LoudnessCanvasProps {
  loudness: RefObject<LoudnessSample[]>;
  /** The microphone or a playback is being listened to. */
  active: boolean;
  /** A small version: no labels. */
  compact?: boolean;
  /** A picture that never changes: "now" is its last sample. */
  still?: boolean;
  label?: string;
}

const LABEL_H = 18;        // room under the plot for the time axis
const NOW_ROOM = 220;      // narrower, "2 s" would touch "now"

/** The overall loudness of the sound over the last 10 seconds, so a beat shows as a slow wave. */
const LoudnessCanvas: React.FC<LoudnessCanvasProps> = ({ loudness, active, compact = false, still = false, label }) => {
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const { width, height } = useElementSize(canvasRef);   // fills its box

  const setup = useCallback<CanvasSetup>(({ ctx, width: W, height, palette }) => {
    const H = compact ? height : height - LABEL_H;
    const xOf = (secondsAgo: number) => W - (secondsAgo / LOUDNESS_SECONDS) * W;

    const draw = () => {
      ctx.clearRect(0, 0, W, height);
      drawScreen(ctx, palette, W, H);
      if (!compact) {
        // Dotted graticule every 2 s, with fine ticks every second; labelled seconds under the plot.
        ctx.font = canvasFont();
        ctx.textBaseline = 'top';
        ctx.fillStyle = ctx.strokeStyle = palette.inkSoft;
        for (let s = 0; s <= LOUDNESS_SECONDS; s++) {
          const labelled = s === 0 || (s === 2 && W >= NOW_ROOM) || s === 6 || s === LOUDNESS_SECONDS;
          const x = Math.round(xOf(s)) + 0.5;
          ctx.strokeStyle = palette.inkSoft;
          ctx.beginPath(); ctx.moveTo(x, H); ctx.lineTo(x, H + (s % 2 === 0 ? 6 : 3)); ctx.stroke();
          if (s % 2 !== 0) continue;
          if (s > 0 && s < LOUDNESS_SECONDS) {
            ctx.strokeStyle = alpha(palette.ink, 0.18);
            ctx.setLineDash([1, 3]);
            ctx.beginPath(); ctx.moveTo(x, 1); ctx.lineTo(x, H - 1); ctx.stroke();
            ctx.setLineDash([]);
          }
          ctx.textAlign = s === 0 ? 'right' : s === LOUDNESS_SECONDS ? 'left' : 'center';
          if (labelled) ctx.fillText(s === 0 ? 'now' : `\u2212${s} s`, s === 0 ? x - 1 : s === LOUDNESS_SECONDS ? x + 1 : x, H + 8);
        }
        ctx.textAlign = 'left';
        ctx.fillText(`${LEVEL_RANGE_DB} dB`, 4, 3);
      }
      const samples = loudness.current;
      if (!active || samples.length === 0) {
        ctx.fillStyle = palette.inkSoft;
        ctx.font = canvasFont();
        ctx.textAlign = 'center';
        ctx.textBaseline = 'middle';
        ctx.fillText(active ? 'NO SIGNAL' : 'MIC OFF', W / 2, H / 2);
        return;
      }
      const now = still ? samples[samples.length - 1].t : performance.now();
      let max = 1e-10;
      for (const s of samples) if (s.rms > max) max = s.rms;
      // Log scale, 40 dB below the loudest moment: the quiet sustain stays visible after a loud attack.
      const yOf = (v: number) => H - 3 - levelFraction(v, max) * (H - 8);
      const at = (t: number) => xOf((now - t) / 1000);
      ctx.beginPath();
      ctx.moveTo(at(samples[0].t), H - 1);
      for (const s of samples) ctx.lineTo(at(s.t), yOf(s.rms));
      ctx.lineTo(at(samples[samples.length - 1].t), H - 1);
      ctx.closePath();
      ctx.fillStyle = alpha(palette.ink, 0.06);
      ctx.fill();
      ctx.beginPath();
      samples.forEach((s, i) => { if (i === 0) ctx.moveTo(at(s.t), yOf(s.rms)); else ctx.lineTo(at(s.t), yOf(s.rms)); });
      ctx.strokeStyle = palette.inkSoft;
      ctx.lineWidth = 1.25;
      ctx.stroke();
    };
    draw();
    return active && !still ? draw : undefined;
  }, [loudness, active, compact, still]);
  useCanvas(canvasRef, setup, { width, height });

  return (
    <canvas
      ref={canvasRef}
      role={label ? 'img' : undefined}
      aria-label={label}
      className="absolute inset-0 w-full h-full"
    />
  );
};

export default LoudnessCanvas;
