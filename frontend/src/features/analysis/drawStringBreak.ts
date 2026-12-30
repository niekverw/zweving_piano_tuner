import type { Palette } from '../../shared/useCanvas';
import { midiToNoteName } from '../../utils/midi';
import type { StringBreak } from './compareData';
import type { PlotGeometry } from './PlotFrame';

/** Something drawn that the label must not lie on: a piece of a line, or a dot when both ends are the same. */
export type Segment = readonly [x1: number, y1: number, x2: number, y2: number];

const LABEL = 'Another type of string from here?';
/** Kept free at the top of the plot for the axis text and its (i), and at the bottom for the arrows of clipped lines. */
const TOP_ROOM = 44, BOTTOM_ROOM = 18;
/** Kept free around the label, and its height. */
const CLEAR = 5, HEIGHT = 14;

/** What the (i) says of the line. */
export const stringBreakText = ({ lo, hi }: StringBreak): string =>
  `Stiffness jumps between ${midiToNoteName(lo)} and ${midiToNoteName(hi)}. The type of string probably changes there, for example from the bass section to the next.`;

/** Whether a segment passes through a box. */
function crosses([x1, y1, x2, y2]: Segment, left: number, top: number, right: number, bottom: number): boolean {
  let from = 0, to = 1;
  for (const [p, q] of [[x1 - x2, x1 - left], [x2 - x1, right - x1], [y1 - y2, y1 - top], [y2 - y1, bottom - y1]]) {
    if (p === 0) { if (q < 0) return false; } else if (p < 0) from = Math.max(from, q / p); else to = Math.min(to, q / p);
  }
  return from <= to;
}

/**
 * The thin dashed line between the two notes where the strings probably change. The line is drawn at once, so that the
 * curves lie over it. What it returns puts the label beside it, as low as there is room among what is `taken` and clear
 * of the selected note's line, which the frame draws; without room there is only the line.
 */
export function drawStringBreak(ctx: CanvasRenderingContext2D, palette: Palette, { margin, plotW, bottom, xOf }: PlotGeometry, { lo, hi }: StringBreak, selectedMidi: number | null, scaleTop = margin.top): (taken: readonly Segment[]) => void {
  const x = Math.round(xOf((lo + hi) / 2)) + 0.5;
  ctx.save();
  ctx.strokeStyle = palette.inkSoft;
  ctx.lineWidth = 1;
  ctx.setLineDash([5, 4]);
  ctx.beginPath(); ctx.moveTo(x, margin.top); ctx.lineTo(x, bottom); ctx.stroke();
  ctx.restore();

  return (taken) => {
    const width = ctx.measureText(LABEL).width;
    if (selectedMidi !== null) taken = [...taken, [xOf(selectedMidi), margin.top, xOf(selectedMidi), bottom]];
    for (let y = bottom - BOTTOM_ROOM; y >= Math.max(margin.top + TOP_ROOM, scaleTop + 16); y -= 4) {
      for (const left of [x + 6, x - 6 - width]) {
        if (left < margin.left + 2 || left + width > margin.left + plotW) continue;
        if (taken.some((s) => crosses(s, left - CLEAR, y - HEIGHT / 2 - CLEAR, left + width + CLEAR, y + HEIGHT / 2 + CLEAR))) continue;
        ctx.fillStyle = palette.page;
        ctx.fillRect(left - 2, y - HEIGHT / 2, width + 4, HEIGHT);
        ctx.fillStyle = palette.inkSoft;
        ctx.textAlign = 'left';
        ctx.fillText(LABEL, left, y);
        return;
      }
    }
  };
}
