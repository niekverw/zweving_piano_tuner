import { centsToHz } from '../../utils/cents';
import { SPECTRUM_MAX_HZ } from './spectrumScale';
import type { PartialReading } from './partialCents';

/** Each zoom panel shows the spectrum this many cents either side of the expected partial. */
export const ZOOM_WINDOW_CENTS = 30;
/** Faint ticks inside each panel, in cents either side of the centre line. */
export const ZOOM_TICK_CENTS = [5, 20] as const;
/** Partials 1 to this number get a panel (those below the plotted range). */
export const ZOOM_MAX_PARTIAL = 8;
/** Every panel's height covers this many dB below the strongest partial, so heights compare. */
export const ZOOM_DB_RANGE = 50;

/** Horizontal position inside a panel `width` wide: -30 cents at 0, +30 at `width`, the expected partial in the middle. */
export function centsToX(cents: number, width: number): number {
  return ((cents + ZOOM_WINDOW_CENTS) / (2 * ZOOM_WINDOW_CENTS)) * width;
}

/** The expected partials that get a panel: partial 1 to 8, with a known position below the top of the plot. */
export function zoomPartials(expectedHz: readonly number[]): { n: number; expectedHz: number }[] {
  const out: { n: number; expectedHz: number }[] = [];
  for (let i = 0; i < Math.min(expectedHz.length, ZOOM_MAX_PARTIAL); i++) {
    const hz = expectedHz[i];
    if (Number.isFinite(hz) && hz > 0 && hz < SPECTRUM_MAX_HZ) out.push({ n: i + 1, expectedHz: hz });
  }
  return out;
}

/** Linear magnitude at `hz`, read between the two nearest bins of a spectrum of `numBins` bins. */
export function magnitudeAtHz(linBuf: Float32Array, numBins: number, sampleRate: number, hz: number): number {
  const pos = (hz * numBins * 2) / sampleRate;
  const lo = Math.floor(pos);
  if (lo < 0 || lo + 1 >= numBins) return 0;
  const t = pos - lo;
  return linBuf[lo] * (1 - t) + linBuf[lo + 1] * t;
}

/** The spectrum across a panel's window: `points` linear magnitudes from -30 to +30 cents. */
export function zoomProfile(linBuf: Float32Array, numBins: number, sampleRate: number, expectedHz: number, points: number): Float32Array {
  const out = new Float32Array(points);
  for (let i = 0; i < points; i++) {
    const cents = -ZOOM_WINDOW_CENTS + (2 * ZOOM_WINDOW_CENTS * i) / Math.max(1, points - 1);
    out[i] = magnitudeAtHz(linBuf, numBins, sampleRate, centsToHz(expectedHz, cents));
  }
  return out;
}

/** The strongest accepted peak among the readings (linear), or 0 when there is none. */
export function strongestAmp(readings: readonly PartialReading[]): number {
  let max = 0;
  for (const r of readings) if (r.peak && r.peak.amp > max) max = r.peak.amp;
  return max;
}

/** A level in dB relative to the strongest partial (0 for the strongest, negative below). Null without a reference. */
export function levelDb(amp: number, referenceAmp: number): number | null {
  if (!(amp > 0) || !(referenceAmp > 0)) return null;
  return 20 * Math.log10(amp / referenceAmp);
}

/** Height of a magnitude as 0..1 on the shared scale: 0 dB is the top, ZOOM_DB_RANGE below is the bottom. */
export function levelFraction(amp: number, referenceAmp: number): number {
  const db = levelDb(amp, referenceAmp);
  if (db === null) return 0;
  return Math.min(1, Math.max(0, (db + ZOOM_DB_RANGE) / ZOOM_DB_RANGE));
}
