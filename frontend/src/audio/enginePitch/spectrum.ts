import { realMagnitude } from './fft';

/** Blackman-Harris window, symmetric, as scipy.signal.windows.blackmanharris(M). */
let windowCache: Float64Array | null = null;

export function blackmanHarris(m: number): Float64Array {
  if (windowCache && windowCache.length === m) return windowCache;
  const w = new Float64Array(m);
  const a = [0.35875, 0.48829, 0.14128, 0.01168];
  for (let i = 0; i < m; i++) {
    const fac = -Math.PI + (2 * Math.PI * i) / (m - 1);
    w[i] = a[0] + a[1] * Math.cos(fac) + a[2] * Math.cos(2 * fac) + a[3] * Math.cos(3 * fac);
  }
  windowCache = w;
  return w;
}

/** Magnitude spectrum of the segment: mean removed, Blackman-Harris window, zero padded to at least 4x (power of two). */
export function magnitudeSpectrum(segment: ArrayLike<number>, sr: number): { df: number; mag: Float64Array } {
  const len = segment.length;
  let mean = 0;
  for (let i = 0; i < len; i++) mean += segment[i];
  mean /= len;
  const n = 2 ** Math.ceil(Math.log2(Math.max(len, 1024) * 4));
  const x = new Float64Array(n);
  const w = blackmanHarris(len);
  for (let i = 0; i < len; i++) x[i] = (segment[i] - mean) * w[i];
  const mag = realMagnitude(x);
  return { df: sr / n, mag };
}

/** Median of values[from, to) (the mean of the two middle ones for an even count), like numpy.median. Reorders `scratch`. */
export function medianOf(values: ArrayLike<number>, scratch?: Float64Array): number {
  const n = values.length;
  const a = scratch && scratch.length >= n ? scratch.subarray(0, n) : new Float64Array(n);
  for (let i = 0; i < n; i++) a[i] = values[i];
  const mid = n >> 1;
  const upper = nthElement(a, mid);
  if (n % 2 === 1) return upper;
  // for an even count the lower middle is the largest of the elements left of `mid`
  let lower = -Infinity;
  for (let i = 0; i < mid; i++) if (a[i] > lower) lower = a[i];
  return 0.5 * (lower + upper);
}

/** Quickselect: afterwards a[k] is the k-th smallest and smaller-or-equal values sit before it. */
function nthElement(a: Float64Array, k: number): number {
  let lo = 0;
  let hi = a.length - 1;
  while (lo < hi) {
    const pivot = a[(lo + hi) >> 1];
    let i = lo;
    let j = hi;
    while (i <= j) {
      while (a[i] < pivot) i++;
      while (a[j] > pivot) j--;
      if (i <= j) { const t = a[i]; a[i] = a[j]; a[j] = t; i++; j--; }
    }
    if (k <= j) hi = j;
    else if (k >= i) lo = i;
    else break;
  }
  return a[k];
}

/** Samples per window the quick prominence test looks at, and the margin (dB) that makes its rejection safe. */
const SAMPLE_TARGET = 128;
const SAMPLE_MARGIN_DB = 4;

function sampledMedian(db: Float64Array, from: number, to: number, stride: number, scratch: Float64Array): number {
  let k = 0;
  for (let i = from; i < to; i += stride) scratch[k++] = db[i];
  return medianOf(scratch.subarray(0, k), scratch);
}

export interface SpectralPeaks {
  freq: Float64Array;
  prominenceDb: Float64Array;
}

/** Local maxima of x[lo, hi), plateaus counted once at their middle (scipy.signal.find_peaks without conditions). */
function localMaxima(x: Float64Array, lo: number, hi: number): number[] {
  const out: number[] = [];
  let i = lo + 1;
  const last = hi - 1;
  while (i < last) {
    if (x[i - 1] < x[i]) {
      let ahead = i + 1;
      while (ahead < last && x[ahead] === x[i]) ahead++;
      if (x[ahead] < x[i]) {
        out.push((i + ahead - 1) >> 1);
        i = ahead;
      }
    }
    i++;
  }
  return out;
}

/**
 * Interpolated peaks in [fLo, fHi] (engine find_spectral_peaks): parabola on the log magnitude, prominence
 * = peak level minus the median level within +-floorHalfwidthHz, spectral skirts of much stronger peaks dropped.
 */
export function findSpectralPeaks(
  df: number,
  mag: Float64Array,
  fLo: number,
  fHi: number,
  floorHalfwidthHz: number,
  minProminenceDb: number,
  naturalResHz: number,
): SpectralPeaks {
  const lo = Math.max(2, Math.floor(fLo / df));
  const hi = Math.min(mag.length - 2, Math.floor(fHi / df));
  if (hi <= lo) return { freq: new Float64Array(0), prominenceDb: new Float64Array(0) };
  const w = Math.max(3, Math.floor(floorHalfwidthHz / df));
  // Level in dB, needed only where a peak or its floor window can lie.
  const dbFrom = Math.max(0, lo - w - 1);
  const dbTo = Math.min(mag.length, hi + w + 2);
  const db = new Float64Array(mag.length);
  for (let i = dbFrom; i < dbTo; i++) db[i] = 20 * Math.log10(mag[i] + 1e-20);
  const scratch = new Float64Array(2 * w + 1);
  const stride = Math.floor((2 * w + 1) / SAMPLE_TARGET);
  const thin = new Float64Array(Math.ceil((2 * w + 1) / Math.max(stride, 1)) + 1);
  const freq: number[] = [];
  const prom: number[] = [];
  for (const p of localMaxima(mag, lo, hi)) {
    const a = db[p - 1], b = db[p], c = db[p + 1];
    const den = a - 2 * b + c;
    if (!(den < 0)) continue;
    const dd = (0.5 * (a - c)) / den;
    const from = Math.max(0, p - w);
    const to = Math.min(db.length, p + w + 1);
    // Most local maxima are noise bumps far below the prominence limit: a median of a thin sample of the window
    // (error well under 1 dB) rejects them; only the rest get the exact median.
    if (stride > 1 && b - sampledMedian(db, from, to, stride, thin) < minProminenceDb - SAMPLE_MARGIN_DB) continue;
    const floor = medianOf(db.subarray(from, to), scratch);
    const pr = b - floor;
    if (pr >= minProminenceDb) {
      freq.push((p + dd) * df);
      prom.push(pr);
    }
  }
  let keep = freq.map(() => true);
  if (naturalResHz > 0 && freq.length > 1) {
    keep = freq.map((fi, i) => {
      for (let j = 0; j < freq.length; j++) {
        const diff = prom[j] - prom[i];
        if (diff > 15 && Math.abs(freq[j] - fi) < (8 + Math.max(diff, 0) / 3) * naturalResHz) return false;
      }
      return true;
    });
  }
  return {
    freq: Float64Array.from(freq.filter((_, i) => keep[i])),
    prominenceDb: Float64Array.from(prom.filter((_, i) => keep[i])),
  };
}
