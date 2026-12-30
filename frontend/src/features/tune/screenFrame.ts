import type { Palette } from '../../shared/useCanvas';

/** The 1px edge every graph screen has. Draw it again after data that reaches the edge. */
export function frameScreen(ctx: CanvasRenderingContext2D, palette: Palette, w: number, h: number, x = 0, y = 0): void {
  ctx.strokeStyle = palette.line;
  ctx.lineWidth = 1;
  ctx.setLineDash([]);
  ctx.strokeRect(x + 0.5, y + 0.5, w - 1, h - 1);
}

/** A graph screen: the darkest surface inside its edge. */
export function drawScreen(ctx: CanvasRenderingContext2D, palette: Palette, w: number, h: number, x = 0, y = 0): void {
  ctx.fillStyle = palette.page;
  ctx.fillRect(x, y, w, h);
  frameScreen(ctx, palette, w, h, x, y);
}
