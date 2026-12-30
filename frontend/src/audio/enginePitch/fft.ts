/** Iterative radix-2 complex FFT, in place on separate real and imaginary arrays (length a power of two). */

const twiddleCache = new Map<number, { cos: Float64Array; sin: Float64Array }>();

function twiddles(n: number): { cos: Float64Array; sin: Float64Array } {
  let t = twiddleCache.get(n);
  if (!t) {
    const half = n >> 1;
    const cos = new Float64Array(half);
    const sin = new Float64Array(half);
    for (let i = 0; i < half; i++) {
      const a = (-2 * Math.PI * i) / n;
      cos[i] = Math.cos(a);
      sin[i] = Math.sin(a);
    }
    t = { cos, sin };
    // Only the sizes in use are kept (a handful: one per window length).
    if (twiddleCache.size > 6) twiddleCache.clear();
    twiddleCache.set(n, t);
  }
  return t;
}

export function fftInPlace(re: Float64Array, im: Float64Array): void {
  const n = re.length;
  // bit reversal
  for (let i = 1, j = 0; i < n; i++) {
    let bit = n >> 1;
    for (; j & bit; bit >>= 1) j ^= bit;
    j ^= bit;
    if (i < j) {
      const tr = re[i]; re[i] = re[j]; re[j] = tr;
      const ti = im[i]; im[i] = im[j]; im[j] = ti;
    }
  }
  const { cos, sin } = twiddles(n);
  for (let len = 2; len <= n; len <<= 1) {
    const half = len >> 1;
    const step = n / len;
    for (let i = 0; i < n; i += len) {
      for (let k = 0, w = 0; k < half; k++, w += step) {
        const a = i + k;
        const b = a + half;
        const xr = re[b] * cos[w] - im[b] * sin[w];
        const xi = re[b] * sin[w] + im[b] * cos[w];
        re[b] = re[a] - xr;
        im[b] = im[a] - xi;
        re[a] += xr;
        im[a] += xi;
      }
    }
  }
}

const realTwiddleCache = new Map<number, { cos: Float64Array; sin: Float64Array }>();

/**
 * Magnitude spectrum (bins 0..N/2) of a real signal of power-of-two length N, through one complex FFT of half
 * the length (the even samples as real parts, the odd ones as imaginary parts).
 */
export function realMagnitude(x: Float64Array): Float64Array {
  const n = x.length;
  const m = n >> 1;
  const re = new Float64Array(m);
  const im = new Float64Array(m);
  for (let k = 0; k < m; k++) { re[k] = x[2 * k]; im[k] = x[2 * k + 1]; }
  fftInPlace(re, im);
  let t = realTwiddleCache.get(n);
  if (!t) {
    const cos = new Float64Array(m + 1);
    const sin = new Float64Array(m + 1);
    for (let k = 0; k <= m; k++) { const a = (-2 * Math.PI * k) / n; cos[k] = Math.cos(a); sin[k] = Math.sin(a); }
    t = { cos, sin };
    if (realTwiddleCache.size > 6) realTwiddleCache.clear();
    realTwiddleCache.set(n, t);
  }
  const mag = new Float64Array(m + 1);
  for (let k = 0; k <= m; k++) {
    const a = k === m ? 0 : k;
    const b = k === 0 ? 0 : m - k;
    const zr = re[a], zi = im[a];
    const cr = re[b], ci = -im[b];                 // conj(Z[M-k])
    const er = 0.5 * (zr + cr), ei = 0.5 * (zi + ci);
    const dr = zr - cr, di = zi - ci;
    const or = 0.5 * di, oi = -0.5 * dr;           // (Z - conj)/(2i)
    const xr = er + t.cos[k] * or - t.sin[k] * oi;
    const xi = ei + t.cos[k] * oi + t.sin[k] * or;
    mag[k] = Math.sqrt(xr * xr + xi * xi);
  }
  return mag;
}
