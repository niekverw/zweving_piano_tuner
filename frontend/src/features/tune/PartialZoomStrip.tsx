import React, { useCallback, useMemo, useRef } from 'react';
import { alpha, canvasFont } from '../../theme';
import { useCanvas, type CanvasSetup } from '../../shared/useCanvas';
import { dbToLinear } from '../../audio/pitchDetection';
import { measurePartials, partialSearchCentreHz, targetPartialsHz, type PartialReading } from './partialCents';
import { IN_TUNE_ENTER_CENTS } from './tuneState';
import { signedCents } from '../../utils/cents';
import {
  ZOOM_TICK_CENTS, ZOOM_WINDOW_CENTS, centsToX, levelDb, levelFraction, strongestAmp, zoomPartials, zoomProfile,
} from './partialZoom';
import type { SpectrumSource } from '../../audio/spectrumSource';
import { drawScreen } from './screenFrame';
import { useElementSize } from '../../shared/useElementSize';

interface PartialZoomStripProps {
  analyser: SpectrumSource | null;
  /** The stored partials of the note (their ratios carry the inharmonicity). */
  storedPartialsHz: readonly number[] | null;
  targetHz: number | null;
  /** Raw f0, only to centre the search (partialSearchCentreHz). */
  f0Hz: number | null;
  /** A small version: the curves only. */
  compact?: boolean;
  still?: boolean;
}

const GAP = 4;
/** Below this strip width the panels wrap to two rows of four. */
const ONE_ROW_MIN_WIDTH = 360;
/** Narrower panels leave out the cent sign, and the level as well. */
const UNIT_MIN_WIDTH = 53;
const LEVEL_MIN_WIDTH = 92;
const TEXT_H = 16;
/** The digits refresh this often; the curves redraw every frame. */
const TEXT_MS = 250;

/**
 * One small panel per partial 1 to 8: the live spectrum within +-30 cents of where that partial should
 * be for the current target, with the peak's offset and
 * its level against the strongest partial. One canvas, drawn from refs, 30 fps.
 */
const PartialZoomStrip: React.FC<PartialZoomStripProps> = ({ analyser, storedPartialsHz, targetHz, f0Hz, compact = false, still = false }) => {
  const wrapRef = useRef<HTMLDivElement>(null);
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const { width, height } = useElementSize(wrapRef);   // fills its box

  const expected = useMemo(
    () => (storedPartialsHz && targetHz ? targetPartialsHz(storedPartialsHz, targetHz) : null),
    [storedPartialsHz, targetHz],
  );
  const panels = useMemo(() => (expected ? zoomPartials(expected) : []), [expected]);
  const cols = compact || width >= ONE_ROW_MIN_WIDTH ? 8 : 4;
  const rows = Math.max(1, Math.ceil(panels.length / cols));

  const live = useRef({ storedPartialsHz, targetHz, f0Hz, panels, cols, rows });
  live.current = { storedPartialsHz, targetHz, f0Hz, panels, cols, rows };

  const setup = useCallback<CanvasSetup>(({ ctx, width, height, palette }) => {
    const binCount = analyser ? analyser.frequencyBinCount : 0;
    const fftBuf = new Float32Array(binCount);
    let lastText = -Infinity;
    let readings: PartialReading[] = [];
    let shown: { text: string; color: string; level: string }[] = [];

    return (ts) => {
      const { storedPartialsHz: stored, targetHz: target, f0Hz: f0, panels: ps, cols: nCols, rows: nRows } = live.current;
      const colW = (width - GAP * (nCols - 1)) / nCols;
      const panelH = (height - GAP * (nRows - 1)) / nRows;
      const textH = compact ? 0 : TEXT_H;

      let lin: Float32Array | null = null;
      if (analyser && stored && target) {
        analyser.getFloatFrequencyData(fftBuf);
        lin = dbToLinear(fftBuf);
        readings = measurePartials(lin, binCount, analyser.context.sampleRate, stored, target, partialSearchCentreHz(target, f0));
      } else {
        readings = [];
      }
      const ref = strongestAmp(readings);

      if (ts - lastText >= TEXT_MS) {
        lastText = ts;
        shown = ps.map((p) => {
          const r = readings[p.n - 1];
          if (!r || r.cents === null || !r.peak) return { text: '—', color: palette.inkSoft, level: '—' };
          const db = levelDb(r.peak.amp, ref);
          return {
            // Narrow panels: two figures before the decimal would run into the partial's number.
            text: `${signedCents(r.cents, colW < UNIT_MIN_WIDTH && Math.abs(r.cents) >= 10 ? 0 : 1)}${colW < UNIT_MIN_WIDTH ? '' : '¢'}`,
            color: Math.abs(r.cents) <= IN_TUNE_ENTER_CENTS ? palette.fieldGood : palette.ink,
            level: db === null ? '—' : `${Math.round(db) === 0 ? '0' : String(Math.round(db)).replace('-', '−')} dB`,
          };
        });
      }

      ctx.clearRect(0, 0, width, height);
      ctx.font = canvasFont();
      ctx.textBaseline = 'top';
      ps.forEach((p, i) => {
        const x0 = (i % nCols) * (colW + GAP);
        const y0 = Math.floor(i / nCols) * (panelH + GAP);
        const plotTop = y0 + textH;
        const plotH = panelH - 2 * textH;

        drawScreen(ctx, palette, colW, panelH, x0, y0);

        // Faint ticks at +-5 and +-20 cents along the bottom of the plot, a centre line at the expected position.
        ctx.strokeStyle = alpha(palette.ink, 0.3);
        for (const c of ZOOM_TICK_CENTS) for (const sgn of [-1, 1]) {
          const tx = Math.round(x0 + centsToX(sgn * c, colW)) + 0.5;
          ctx.beginPath(); ctx.moveTo(tx, plotTop + plotH - 4); ctx.lineTo(tx, plotTop + plotH); ctx.stroke();
        }
        const cx = Math.round(x0 + centsToX(0, colW)) + 0.5;
        ctx.strokeStyle = alpha(palette.ink, 0.45);
        ctx.beginPath(); ctx.moveTo(cx, plotTop); ctx.lineTo(cx, plotTop + plotH); ctx.stroke();

        // The spectrum in the window, on the scale shared by all panels.
        if (lin && analyser && ref > 0) {
          const pts = Math.max(2, Math.floor(colW));
          const prof = zoomProfile(lin, binCount, analyser.context.sampleRate, p.expectedHz, pts);
          ctx.beginPath();
          ctx.moveTo(x0, plotTop + plotH);
          for (let k = 0; k < pts; k++) ctx.lineTo(x0 + (k / (pts - 1)) * colW, plotTop + plotH - levelFraction(prof[k], ref) * (plotH - 2));
          ctx.lineTo(x0 + colW, plotTop + plotH);
          ctx.closePath();
          ctx.fillStyle = alpha(palette.ink, 0.12);
          ctx.fill();
          ctx.beginPath();
          for (let k = 0; k < pts; k++) {
            const y = plotTop + plotH - levelFraction(prof[k], ref) * (plotH - 2);
            if (k === 0) ctx.moveTo(x0, y); else ctx.lineTo(x0 + (k / (pts - 1)) * colW, y);
          }
          ctx.strokeStyle = palette.ink;
          ctx.lineWidth = 1.25;
          ctx.stroke();
        }

        if (compact) return;
        // Readouts: n and the offset on top, the level underneath.
        const sh = shown[i];
        ctx.textAlign = 'left';
        ctx.fillStyle = palette.inkSoft;
        ctx.fillText(String(p.n), x0 + 4, y0 + 2);
        ctx.textAlign = 'right';
        ctx.fillStyle = sh?.color ?? palette.inkSoft;
        ctx.fillText(sh?.text ?? '—', x0 + colW - 4, y0 + 2);
        ctx.fillStyle = palette.inkSoft;
        if (colW > LEVEL_MIN_WIDTH) ctx.fillText(sh?.level ?? '—', x0 + colW - 4, y0 + panelH - TEXT_H + 2);
        ctx.textAlign = 'left';
        ctx.fillText(`±${ZOOM_WINDOW_CENTS}¢`, x0 + 4, y0 + panelH - TEXT_H + 2);
      });
    };

  }, [analyser, compact]);
  useCanvas(canvasRef, setup, { width: panels.length === 0 ? 0 : width, height, still });

  return (
    <div ref={wrapRef} className="absolute inset-0">
      {panels.length === 0 ? (
        <p className="text-sm text-ink-soft">Needs a recording of this note and a target.</p>
      ) : (
        <canvas
          ref={canvasRef}
          role="img"
          aria-label={`Zoom on partials 1 to ${panels[panels.length - 1].n}: spectrum within ${ZOOM_WINDOW_CENTS} cents of each expected partial, with its offset and level`}
          className="absolute inset-0 w-full h-full"
        />
      )}
    </div>
  );
};

export default PartialZoomStrip;
