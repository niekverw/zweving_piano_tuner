import React, { useCallback, useRef } from 'react';
import { useCanvas, type CanvasSetup } from '../../shared/useCanvas';
import { useElementSize } from '../../shared/useElementSize';
import { canvasFont } from '../../theme';
import { PRE_ROLL_MS } from '../../audio/useAudioRecorder';
import type { TakeCurve } from './takeCurve';

/** Room under the curve for the seconds. */
const AXIS = 22;

/**
 * Loudness of the take over its whole length, drawn as it comes in and kept afterwards. Without a take of this note
 * only the axis: nothing is made up.
 */
const TakeCurveChart: React.FC<{ curve: TakeCurve | null; durationMs: number }> = ({ curve, durationMs }) => {
  const box = useRef<HTMLDivElement>(null);
  const canvas = useRef<HTMLCanvasElement>(null);
  const { width, height } = useElementSize(box);
  // The take starts a little before the attack, so it is that much longer than the recording time.
  const seconds = (durationMs + PRE_ROLL_MS) / 1000;
  const draw = useCallback<CanvasSetup>(({ ctx, width: w, height: h, palette }) => {
    const base = h - AXIS;
    const x = (s: number) => 1 + (Math.min(s, seconds) / seconds) * (w - 2);
    ctx.clearRect(0, 0, w, h);
    ctx.lineWidth = 1;
    ctx.strokeStyle = palette.grid;
    ctx.fillStyle = palette.inkSoft;
    ctx.font = canvasFont(13);
    for (let s = 0; s <= seconds; s++) {
      ctx.textAlign = s === 0 ? 'left' : 'center';
      ctx.fillText(`${s} s`, x(s), h - 1);
      if (s === 0) continue;
      ctx.setLineDash([1, 4]);
      ctx.beginPath();
      ctx.moveTo(x(s), 0);
      ctx.lineTo(x(s), base);
      ctx.stroke();
    }
    ctx.setLineDash([]);
    ctx.strokeStyle = palette.ink;
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.moveTo(0, base);
    ctx.lineTo(w, base);
    ctx.stroke();
    const points = curve?.points ?? [];
    if (points.length === 0) return;
    const y = (level: number) => base - 1 - level * (base - 4);
    const trace = () => points.forEach((p) => ctx.lineTo(x(p.at), y(p.level)));
    ctx.beginPath();
    ctx.moveTo(x(0), base);
    trace();
    ctx.lineTo(x(points[points.length - 1].at), base);
    ctx.fillStyle = palette.wash;
    ctx.fill();
    ctx.beginPath();
    ctx.moveTo(x(0), y(points[0].level));
    trace();
    ctx.stroke();
  }, [curve, seconds]);
  useCanvas(canvas, draw, { width, height, surface: 'field' });

  return (
    <div ref={box} className="relative h-full min-h-44 min-w-0">
      <canvas
        ref={canvas}
        role="img"
        aria-label={curve ? 'Loudness of the recording over time' : 'Loudness of the recording: nothing recorded yet'}
        className="absolute inset-0 size-full"
      />
    </div>
  );
};

export default TakeCurveChart;
