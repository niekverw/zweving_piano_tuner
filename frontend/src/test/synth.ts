/**
 * Synthetic piano-like tones and a Web Audio style analyser spectrum, so the
 * pitch code can be tested against known frequencies without a microphone.
 */

export const SAMPLE_RATE = 44100;
export const FFT_SIZE = 32768;

export interface SynthPartial { hz: number; amp: number }

/** Inharmonic partial frequencies f_n = n * f0 * sqrt(1 + B n^2). */
export function inharmonicPartials(f0: number, B: number, count: number): number[] {
  const out: number[] = [];
  for (let n = 1; n <= count; n++) out.push(n * f0 * Math.sqrt(1 + B * n * n));
  return out;
}

/** In-place radix-2 FFT. */
function fft(re: Float64Array, im: Float64Array): void {
  const n = re.length;
  for (let i = 1, j = 0; i < n; i++) {
    let bit = n >> 1;
    for (; j & bit; bit >>= 1) j ^= bit;
    j ^= bit;
    if (i < j) {
      [re[i], re[j]] = [re[j], re[i]];
      [im[i], im[j]] = [im[j], im[i]];
    }
  }
  for (let len = 2; len <= n; len <<= 1) {
    const ang = (-2 * Math.PI) / len;
    const wr = Math.cos(ang);
    const wi = Math.sin(ang);
    for (let i = 0; i < n; i += len) {
      let cr = 1;
      let ci = 0;
      for (let k = 0; k < len / 2; k++) {
        const a = i + k;
        const b = a + len / 2;
        const tr = re[b] * cr - im[b] * ci;
        const ti = re[b] * ci + im[b] * cr;
        re[b] = re[a] - tr;
        im[b] = im[a] - ti;
        re[a] += tr;
        im[a] += ti;
        const ncr = cr * wr - ci * wi;
        ci = cr * wi + ci * wr;
        cr = ncr;
      }
    }
  }
}

/**
 * Linear magnitude spectrum (FFT_SIZE/2 bins) of a sum of sinusoids, windowed
 * like an AnalyserNode (Blackman). Deterministic pseudo-noise is added at
 * `noiseAmp` so peaks have a realistic floor.
 */
export function analyserSpectrum(partials: SynthPartial[], noiseAmp = 0, fftSize = FFT_SIZE): Float32Array {
  const re = new Float64Array(fftSize);
  const im = new Float64Array(fftSize);
  let seed = 12345;
  const rand = () => {
    seed = (seed * 1664525 + 1013904223) >>> 0;
    return seed / 4294967296 - 0.5;
  };
  for (let i = 0; i < fftSize; i++) {
    let s = 0;
    for (const p of partials) s += p.amp * Math.sin((2 * Math.PI * p.hz * i) / SAMPLE_RATE + p.hz);
    s += noiseAmp * rand();
    const w = 0.42 - 0.5 * Math.cos((2 * Math.PI * i) / fftSize) + 0.08 * Math.cos((4 * Math.PI * i) / fftSize);
    re[i] = s * w;
  }
  fft(re, im);
  const bins = fftSize / 2;
  const out = new Float32Array(bins);
  for (let k = 0; k < bins; k++) out[k] = Math.hypot(re[k], im[k]) / fftSize;
  return out;
}

/** A piano-like tone: decaying partial amplitudes, optionally with a weak fundamental. */
export function pianoTone(f0: number, B: number, opts: { count?: number; weakFundamental?: boolean } = {}): SynthPartial[] {
  const count = opts.count ?? 12;
  return inharmonicPartials(f0, B, count)
    .filter((hz) => hz < SAMPLE_RATE / 2 - 100)
    .map((hz, i) => {
      let amp = 0.3 / Math.pow(i + 1, 0.9);
      if (opts.weakFundamental && i === 0) amp *= 0.05;
      return { hz, amp };
    });
}

