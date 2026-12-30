/**
 * The main meter: a trailing pointer. Across is the error in cents (flat left, sharp right), up is time, "now" at the
 * bottom and the last 3 s above it. It draws the TuneView and nothing else.
 */
import React, { useCallback, useEffect, useRef } from 'react';
import { canvasFont, type Palette } from '../../theme';
import { useCanvas, type CanvasSetup } from '../../shared/useCanvas';
import { useElementSize } from '../../shared/useElementSize';
import { signedCents } from '../../utils/cents';
import { centsToScopeX, dampMarker, pushScopeSample, scopeAge, SCOPE_HISTORY_MS, type ScopeSample } from './meterMath';
import { IN_TUNE_ENTER_CENTS, IN_TUNE_LEAVE_CENTS, METER_RANGE_CENTS } from './tuneState';
import type { HeldView } from './verdictHold';

const SCALE_H = 34;          // the labelled scale under the trail
const PAD = 12;
const DOT_R = 12;
const DOT_LIFT = 18;         // the dot's centre above the axis
const NEEDLE_H = 84;
const TRAIL_NEW = 8;
const TRAIL_OLD = 1.5;
const STEP_MS = 500;         // reduced motion: the trail moves in steps
const LABELS = [-METER_RANGE_CENTS, -20, -5, 0, 5, 20, METER_RANGE_CENTS];
const GRID = [-20, -10, -5, 5, 10, 20];
const TICKS = Array.from({ length: 2 * METER_RANGE_CENTS + 1 }, (_, i) => i - METER_RANGE_CENTS)
  .filter((c) => { const a = Math.abs(c); return a <= 5 || (a <= 20 && a % 5 === 0) || a % 10 === 0; });

const FIELD_COLOUR = { act: 'fieldAct', wait: 'fieldWait', inTune: 'fieldGood' } as const;

function line(ctx: CanvasRenderingContext2D, x0: number, y0: number, x1: number, y1: number) {
  ctx.beginPath();
  ctx.moveTo(x0, y0);
  ctx.lineTo(x1, y1);
  ctx.stroke();
}

interface Trace { shown: number | null; history: ScopeSample[] }

/** The band, grid and scale: everything that does not move with the reading, and the widened band while in tune. */
function drawScale(ctx: CanvasRenderingContext2D, W: number, H: number, p: Palette, xOf: (c: number) => number, wide: number) {
  const sh = H - SCALE_H;
  const bottom = sh - DOT_LIFT;
  const [z0, z1] = [xOf(-IN_TUNE_ENTER_CENTS), xOf(IN_TUNE_ENTER_CENTS)];
  ctx.fillStyle = p.fieldZone;
  ctx.fillRect(z0, 0, z1 - z0, sh);
  if (wide > 0) {
    const [h0, h1] = [xOf(-IN_TUNE_LEAVE_CENTS), xOf(IN_TUNE_LEAVE_CENTS)];
    ctx.save();
    ctx.globalAlpha = wide;
    ctx.fillRect(h0, 0, z0 - h0, sh);
    ctx.fillRect(z1, 0, h1 - z1, sh);
    ctx.strokeStyle = p.ink;
    ctx.lineWidth = 1;
    ctx.setLineDash([4, 4]);
    line(ctx, h0, 0, h0, sh);
    line(ctx, h1, 0, h1, sh);
    ctx.restore();
  }
  ctx.strokeStyle = p.ink;
  ctx.lineWidth = 1.25;
  line(ctx, z0, 0, z0, sh);
  line(ctx, z1, 0, z1, sh);

  ctx.strokeStyle = p.grid;
  ctx.lineWidth = 1;
  ctx.setLineDash([1, 4]);
  for (const c of GRID) line(ctx, xOf(c), 0, xOf(c), sh);
  const yOfS = (s: number) => bottom - ((s * 1000) / SCOPE_HISTORY_MS) * (bottom - 6);
  for (let s = 1; s < SCOPE_HISTORY_MS / 1000; s++) line(ctx, PAD, yOfS(s), W - PAD, yOfS(s));
  ctx.setLineDash([]);
  ctx.strokeStyle = p.ink;
  line(ctx, xOf(0), 0, xOf(0), sh);
  line(ctx, PAD, sh, W - PAD, sh);
  for (const c of TICKS) line(ctx, xOf(c), sh, xOf(c), sh + (LABELS.includes(c) ? 9 : 5));

  ctx.fillStyle = p.ink;
  ctx.font = canvasFont(18);
  ctx.textBaseline = 'alphabetic';
  for (const c of LABELS) {
    // On a narrow screen the +-5 labels, and then the +-20, would run into their neighbours.
    if ((W < 420 && Math.abs(c) === 5) || (W < 300 && Math.abs(c) === 20)) continue;
    const left = c === -METER_RANGE_CENTS, right = c === METER_RANGE_CENTS;
    ctx.textAlign = left ? 'left' : right ? 'right' : 'center';
    ctx.fillText(c === 0 ? '0' : signedCents(c, 0), left ? 1 : right ? W - 1 : xOf(c), H - 3);
  }
  ctx.textAlign = 'left';
  ctx.font = canvasFont();
  ctx.fillStyle = p.inkSoft;
  for (let s = 1; s < SCOPE_HISTORY_MS / 1000; s++) ctx.fillText(`${s} s ago`, PAD + 4, yOfS(s) - 4);
}

/** The trail, newest at the bottom and widest. It breaks where there was no signal. */
function drawTrail(ctx: CanvasRenderingContext2D, ts: number, points: ScopeSample[], xOf: (c: number) => number,
  yOf: (t: number) => number, view: HeldView, p: Palette, reducedMotion: boolean) {
  const weak = view.marker === 'dashed';
  ctx.strokeStyle = weak ? p.inkSoft : p.ink;
  ctx.lineCap = 'round';
  for (let i = 1; i < points.length; i++) {
    const a = points[i - 1], b = points[i];
    if (a.cents === null || b.cents === null) continue;
    if (weak && !reducedMotion && i % 6 > 3) continue;   // dashed
    const k = 1 - scopeAge(ts, b.t);
    const width = reducedMotion ? 1.5 : TRAIL_OLD + (TRAIL_NEW - TRAIL_OLD) * k * k;
    ctx.globalAlpha = reducedMotion ? 1 : 0.4 + 0.6 * k;
    ctx.lineWidth = width;
    line(ctx, xOf(a.cents), yOf(a.t), xOf(b.cents), yOf(b.t));
    // An estimate has a hollow trail.
    if (view.estimated && !reducedMotion && width > 3) {
      ctx.save();
      ctx.globalAlpha = 1;
      ctx.strokeStyle = p[FIELD_COLOUR[view.field]];
      ctx.lineWidth = width - 3;
      line(ctx, xOf(a.cents), yOf(a.t), xOf(b.cents), yOf(b.t));
      ctx.restore();
    }
    if (reducedMotion) {
      ctx.fillStyle = ctx.strokeStyle;
      ctx.beginPath();
      ctx.arc(xOf(b.cents), yOf(b.t), 2 + 2 * k, 0, Math.PI * 2);
      ctx.fill();
    }
  }
  ctx.globalAlpha = 1;
}

function drawPointer(ctx: CanvasRenderingContext2D, cents: number, xOf: (c: number) => number, bottom: number, axis: number,
  view: HeldView, p: Palette) {
  const weak = view.marker === 'dashed';
  const colour = weak ? p.inkSoft : p.ink;
  const x = xOf(cents);
  ctx.save();
  if (view.estimated && view.marginCents !== null) {
    const a = xOf(cents - view.marginCents), b = xOf(cents + view.marginCents);
    ctx.fillStyle = p[FIELD_COLOUR[view.field]];
    ctx.fillRect(a, bottom - 13, b - a, 26);
    ctx.strokeStyle = colour;
    ctx.lineWidth = 2;
    ctx.setLineDash([6, 4]);
    ctx.strokeRect(a, bottom - 13, b - a, 26);
  }
  ctx.strokeStyle = ctx.fillStyle = colour;
  ctx.lineWidth = 5;
  ctx.setLineDash(weak ? [5, 4] : []);
  line(ctx, x, bottom - NEEDLE_H, x, axis);
  ctx.setLineDash([]);
  if (view.field === 'inTune' && !view.pending) {
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.arc(x, bottom, DOT_R + 5, 0, Math.PI * 2);
    ctx.stroke();
  }
  ctx.beginPath();
  ctx.arc(x, bottom, DOT_R, 0, Math.PI * 2);
  if (weak || view.estimated) {
    ctx.fillStyle = p[FIELD_COLOUR[view.field]];
    ctx.fill();
    ctx.lineWidth = 2.5;
    ctx.stroke();
  } else ctx.fill();
  ctx.restore();
}

/** `resetKey`: the note and string. A change clears the trail, so no earlier reading is drawn for the new one. */
const TrailMeter: React.FC<{ view: HeldView; resetKey: string }> = ({ view, resetKey }) => {
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const box = useElementSize(canvasRef);
  const live = useRef(view);
  // The damped pointer and the trail outlive the canvas being set up again (a resize, another theme).
  const trace = useRef<Trace>({ shown: null, history: [] });
  const wide = useRef(0);
  useEffect(() => { live.current = view; }, [view]);
  useEffect(() => { trace.current = { shown: null, history: [] }; }, [resetKey]);

  const setup = useCallback<CanvasSetup>(({ ctx, width: W, height: H, palette, reducedMotion }) => {
    const sh = H - SCALE_H;
    const bottom = sh - DOT_LIFT;
    const xOf = (c: number) => PAD + centsToScopeX(c) * (W - 2 * PAD);
    let drawn = -Infinity;
    return (ts, dt) => {
      if (reducedMotion && ts - drawn < STEP_MS) return;
      drawn = ts;
      const v = live.current;
      const t = trace.current;
      const target = v.meterCents;
      // A gap in the signal drops the pointer at once.
      t.shown = target === null ? null : t.shown === null || reducedMotion ? target : dampMarker(t.shown, target, dt);
      t.history = pushScopeSample(t.history, ts, t.shown);
      const widen = v.bandCents > IN_TUNE_ENTER_CENTS;
      wide.current = reducedMotion ? Number(widen) : Math.min(1, Math.max(0, wide.current + (widen ? dt : -dt) / 300));
      // The pointer is damped, so hold it inside the band the moment the word says in tune.
      const pointer = t.shown !== null && widen ? Math.min(v.bandCents, Math.max(-v.bandCents, t.shown)) : t.shown;

      ctx.clearRect(0, 0, W, H);
      drawScale(ctx, W, H, palette, xOf, widen ? Math.max(wide.current, 0.01) : wide.current);
      ctx.save();
      ctx.beginPath();
      ctx.rect(0, 0, W, sh);
      ctx.clip();
      drawTrail(ctx, ts, t.history, xOf, (at) => bottom - scopeAge(ts, at) * (bottom - 6), v, palette, reducedMotion);
      ctx.restore();

      if (pointer !== null) drawPointer(ctx, pointer, xOf, bottom, sh, v, palette);
      else if (v.meterMessage) {
        ctx.font = canvasFont(18, 600);
        const width = ctx.measureText(v.meterMessage).width + 24;
        ctx.fillStyle = palette[FIELD_COLOUR[v.field]];
        ctx.fillRect((W - width) / 2, sh / 2 - 18, width, 36);
        ctx.fillStyle = palette.ink;
        ctx.textAlign = 'center';
        ctx.textBaseline = 'middle';
        ctx.fillText(v.meterMessage, W / 2, sh / 2 + 1, W - 8);
      }
    };
  }, []);
  useCanvas(canvasRef, setup, { width: box.width, height: box.height, surface: 'field' });

  return (
    <canvas
      ref={canvasRef}
      role="img"
      aria-label="Tuning meter: the pointer shows the error in cents, too low to the left, too high to the right; the trail above it is the last 3 seconds"
      className="absolute inset-0 w-full h-full"
    />
  );
};

export default TrailMeter;
