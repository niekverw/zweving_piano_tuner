import { canvasFont } from '../../theme';
import type { Palette } from '../../shared/useCanvas';
import { dotRadius, outside, type Dot, type ValueRange } from './chartMath';

/** Where the dots of one graph go. `top` and `bottom` are the edges of its scale. */
export interface DotPlace {
  xOf: (note: number) => number;
  yOf: (value: number) => number;
  range: ValueRange;
  top: number;
  bottom: number;
  /** Px between two keys. */
  step: number;
  selectedMidi: number | null;
}

/**
 * A dot per note: filled when measured, hollow when estimated, "!" when the recording is doubtful, a ring around one
 * that is far from the fitted line. A value beyond the scale is an arrow at that edge.
 */
export function drawDots(ctx: CanvasRenderingContext2D, palette: Palette, dots: readonly Dot[], at: DotPlace): void {
  const radius = dotRadius(at.step);
  const bang = (x: number, y: number, size: number) => {
    ctx.font = canvasFont(size, 700);
    ctx.lineWidth = 3;
    ctx.strokeStyle = palette.page;
    ctx.strokeText('!', x, y);
    ctx.fillStyle = palette.ink;
    ctx.fillText('!', x, y);
  };
  ctx.save();
  ctx.setLineDash([]);
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  for (const dot of dots) {
    const x = at.xOf(dot.note);
    const side = outside(dot.value, at.range);
    if (side) {
      const d = side === 'up' ? 1 : -1;
      const y = side === 'up' ? at.top + 1 : at.bottom - 1;
      const half = Math.min(4, at.step / 2 + 0.6);
      ctx.fillStyle = palette.ink;
      ctx.beginPath(); ctx.moveTo(x, y); ctx.lineTo(x - half, y + 7 * d); ctx.lineTo(x + half, y + 7 * d); ctx.closePath(); ctx.fill();
      if (dot.kind === 'doubtful') bang(x, y + 16 * d, 14);
      continue;
    }
    const y = at.yOf(dot.value);
    const selected = dot.note === at.selectedMidi;
    if (dot.kind === 'doubtful') bang(x, y, selected ? 20 : 14);
    else {
      const hollow = dot.kind === 'estimated';
      ctx.fillStyle = hollow ? palette.page : palette.ink;
      ctx.strokeStyle = hollow ? palette.ink : palette.page;
      ctx.lineWidth = hollow ? 1.4 : 1;
      ctx.beginPath(); ctx.arc(x, y, selected ? radius + 2.4 : radius, 0, Math.PI * 2); ctx.fill(); ctx.stroke();
    }
    if (dot.anomaly) { ctx.strokeStyle = palette.ink; ctx.lineWidth = 1.25; ctx.beginPath(); ctx.arc(x, y, 7, 0, Math.PI * 2); ctx.stroke(); }
  }
  ctx.restore();
}
