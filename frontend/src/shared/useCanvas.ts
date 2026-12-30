import { useEffect, useSyncExternalStore, type RefObject } from 'react';
import type { Palette, Surface } from '../theme';
import { usePalette } from './usePalette';

export type { Palette };

/** About 30 frames a second. */
export const FRAME_MS = 33;

export interface CanvasScene {
  /** Scaled to the pixel ratio: draw in CSS px. */
  ctx: CanvasRenderingContext2D;
  width: number;
  height: number;
  palette: Palette;
  /** The person asked for less motion (read when the canvas is set up). */
  reducedMotion: boolean;
}

/** Paints one frame. `ts` is the frame's time, `dtMs` the time since the previous painted frame (0 for the first). */
type CanvasFrame = (ts: number, dtMs: number) => void;

/**
 * Sets a canvas up. Return a function to animate it, or nothing when it has been painted once. Keep it stable
 * (useCallback): a new one sets the canvas up again, which clears it.
 */
export type CanvasSetup = (scene: CanvasScene) => CanvasFrame | void;

export interface CanvasOptions {
  /** CSS px. Nothing is drawn while either is 0 (not measured yet). Laying the element out is up to the caller. */
  width: number;
  height: number;
  /** What the canvas lies on; decides its palette. */
  surface?: Surface;
  /** Buffer pixels per CSS px; the screen's own unless given. */
  pixelRatio?: number;
  /** Least time between frames; 0 paints every animation frame. */
  frameMs?: number;
  /** A picture that never changes: one frame is painted, and again only on another size or theme. */
  still?: boolean;
}

const prefersReducedMotion = () => typeof window.matchMedia === 'function' && window.matchMedia('(prefers-reduced-motion: reduce)').matches;

/** The screen's pixel ratio can change under an element that keeps its size: zoom, or a window moved to another screen. */
function watchPixelRatio(changed: () => void): () => void {
  if (typeof window.matchMedia !== 'function') return () => {};
  let query: MediaQueryList;
  const onChange = () => { listen(); changed(); };
  // A query for one ratio only says when that ratio is left, so each change asks for the new one.
  const listen = () => {
    query = window.matchMedia(`(resolution: ${window.devicePixelRatio}dppx)`);
    query.addEventListener?.('change', onChange, { once: true });
  };
  listen();
  return () => query.removeEventListener?.('change', onChange);
}
const screenRatio = () => window.devicePixelRatio || 1;

/** The one place a canvas is sized, scaled and animated. Nothing is painted while the tab is hidden. */
export function useCanvas(
  ref: RefObject<HTMLCanvasElement | null>,
  setup: CanvasSetup,
  { width, height, surface = 'page', pixelRatio, frameMs = FRAME_MS, still = false }: CanvasOptions,
): void {
  const palette = usePalette(surface);   // a new one, and so a repaint, when the theme changes or a font arrives
  const onScreen = useSyncExternalStore(watchPixelRatio, screenRatio);
  useEffect(() => {
    const canvas = ref.current;
    const ctx = canvas?.getContext?.('2d');
    if (!canvas || !ctx || width === 0 || height === 0) return;
    const ratio = pixelRatio ?? onScreen;
    canvas.width = Math.round(width * ratio);
    canvas.height = Math.round(height * ratio);
    ctx.setTransform(ratio, 0, 0, ratio, 0, 0);
    const frame = setup({ ctx, width, height, palette, reducedMotion: prefersReducedMotion() });
    if (!frame) return;
    if (still) { frame(performance.now(), 0); return; }
    let request = 0;
    let last = 0;
    const tick = (ts: number) => {
      request = requestAnimationFrame(tick);
      if (document.hidden || ts - last < frameMs) return;
      const dt = last === 0 ? 0 : ts - last;
      last = ts;
      frame(ts, dt);
    };
    request = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(request);
  }, [ref, setup, width, height, palette, pixelRatio, onScreen, frameMs, still]);
}
