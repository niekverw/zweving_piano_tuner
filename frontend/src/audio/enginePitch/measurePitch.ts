/**
 * Port of the engine's `measure_pitch` (backend/engine/pitch.py, PIT-01, PIT-05, PIT-06): the model fundamental f0
 * and the inharmonicity B of one note, from the partial series of its spectrum.
 *
 *   f_n = n * f0 * sqrt(1 + B n^2)       f0 is the MODEL fundamental, not the first partial.
 *
 * Steps: Blackman-Harris spectrum, peaks with prominence, a coarse (f0, B) grid search, the partial series
 * extended one n at a time (when that loses most of the coarse series: started from that whole series at once, PIT-15)
 * with a weighted least-squares fit (weights n^4 / f^4), a final re-assignment, and
 * (PIT-05) f0 and B as the median over 1-s windows with a 0.25 s hop. From MIDI 76 up B is bounded by the Young prior
 * (PIT-06). f0 comes with its sigma and the flag that it rests on an assumed B (PIT-09). Not ported, because the live
 * meter does not show them: the first partial f1 (PIT-08), coverage and explained weight. Tested against
 * shared/golden/pitch.json.
 */
import { bPrior, coarsePartials, coarseSearch, f0StandardError, lsq, trebleFit, type SeriesFit } from './fit';
import { midiToEtFreq } from '../../utils/midi';
import { PITCH } from './settings';
import { findSpectralPeaks, magnitudeSpectrum, medianOf } from './spectrum';

export interface PitchFit {
  /** "ok" when a partial series was found; else the pitch is not measured. */
  status: 'ok' | 'not_measured';
  reason: string;
  /** Model fundamental, Hz. */
  f0Hz: number | null;
  /** B when measured; null when assumed or unknown. */
  B: number | null;
  /** B assumed from the prior (treble with too few partials), not measured. */
  BAssumed: number | null;
  /** 1200 log2(f0 / f0Et), cents. */
  centsDeviation: number | null;
  /** Sigma of f0, cents (PIT-09: f0MarginCents makes the +-); null with fewer than 3 counting windows (PIT-10). */
  f0SigmaCents: number | null;
  /** f0 rests on an assumed B (whole segment, or most windows), also where B itself was measured. */
  f0Estimated: boolean;
  /** Interval of f0 from this fit's own data (treble: and the B prior), Hz; not replaced by the windows. */
  f0LowHz: number | null;
  f0HighHz: number | null;
  nPartials: number;
  partialNumbers: number[];
  partialsHz: number[];
  /** Windows that gave a fit (f0 and B are medians over them when at least 3). */
  nWindows: number;
  /** f0 of every window that gave a fit, Hz. */
  windowF0Hz: number[];
}

/** Audio samples, as the browser or a test provides them. */
export type Samples = Float32Array | Float64Array | number[];

function slice(x: Samples, a: number, b: number): Samples {
  return Array.isArray(x) ? x.slice(a, b) : x.subarray(a, b);
}

function empty(reason: string): PitchFit {
  return { status: 'not_measured', reason, f0Hz: null, B: null, BAssumed: null, centsDeviation: null, nPartials: 0, partialNumbers: [], partialsHz: [], nWindows: 0, windowF0Hz: [], f0SigmaCents: null, f0Estimated: false, f0LowHz: null, f0HighHz: null };
}

const sqrtShape = (n: number, B: number | null): number => n * Math.sqrt(1 + (B ?? 0) * n * n);

/** The +- to show around an f0: bPriorBandSigmas = 2 sigma, about 95%; null when unknown, never 0 (PIT-09). */
export function f0MarginCents(sigma: number | null): number | null {
  return sigma !== null && Number.isFinite(sigma) && sigma > 0 ? PITCH.bPriorBandSigmas * sigma : null;
}

/**
 * Sigma of a note's f0 from its counting windows (engine _set_margin, PIT-10): the margin combines the reach from f0
 * to the farther end of their median interval with the reach to the farthest window's f0; sigma is the margin over k.
 */
function sigmaFromWindows(f0: number, wf: readonly PitchFit[]): number | null {
  const cents = (hi: number, lo: number): number => 1200 * Math.log2(hi / lo);
  const interval = Math.max(cents(f0, medianOf(wf.map((w) => w.f0LowHz as number))), cents(medianOf(wf.map((w) => w.f0HighHz as number)), f0), 0);
  const windows = Math.max(...wf.map((w) => Math.abs(cents(w.f0Hz as number, f0))));
  return Math.hypot(interval, windows) / PITCH.bPriorBandSigmas || null;
}

/** Expected pitches that get the treble handling (PIT-06). */
const isTreble = (f0Et: number): boolean => f0Et >= 440 * 2 ** ((PITCH.trebleMidi - 69) / 12) * 0.999;

function measureOnce(segment: Samples, sr: number, f0Et: number, search: readonly [number, number], keyB: number | null): PitchFit {
  const treble = isTreble(f0Et);
  const Bp = keyB ?? bPrior(f0Et);
  const Blo = Bp / PITCH.bRangeFactor;
  const Bhi = Bp * PITCH.bRangeFactor;
  // PIT-12: no string has a larger B; wound strings run above the trend below middle C, so its value is the least used
  const bMax = PITCH.bMaxPriorFactor * bPrior(Math.max(f0Et, midiToEtFreq(60)));
  let silent = true;
  for (let i = 0; i < segment.length; i++) if (segment[i] !== 0) { silent = false; break; }
  if (segment.length < sr >> 2 || silent) return empty('segment too short or silent');

  const { df, mag } = magnitudeSpectrum(segment, sr);
  const fHi = Math.min(PITCH.pitchFMaxHz, 0.45 * sr);
  const peaks = findSpectralPeaks(df, mag, 0.6 * f0Et, fHi, Math.max(f0Et * 0.5, 15), PITCH.minProminenceDb, sr / segment.length);
  const pf = peaks.freq;
  const prom = peaks.prominenceDb;
  if (pf.length < (treble ? 1 : 2)) return empty(`only ${pf.length} spectral peaks above the local floor`);

  const wgt = prom.map((p) => Math.min(1, Math.max(0, (p - 10) / 30)));
  let { score, f0: f0c, B: Bc } = coarseSearch(pf, wgt, f0Et, search, treble ? [Blo, Bhi] : null, PITCH.coarseTolCents, treble ? Infinity : bMax);

  if (treble) {
    // A treble note often has ONE clear partial: when one peak is far stronger than everything else, lies where
    // partial 1 of this key can be and the coarse result does not explain it, the series starts from that peak.
    let top = 0;
    for (let i = 1; i < prom.length; i++) if (prom[i] > prom[top]) top = i;
    const fLo1 = f0Et * 2 ** (search[0] / 1200) * Math.sqrt(1 + Bp);
    const fHi1 = f0Et * 2 ** (search[1] / 1200) * Math.sqrt(1 + Bp);
    const pred = [2, 3, 4].map((n) => pf[top] * n * Math.sqrt((1 + Bp * n * n) / (1 + Bp)));
    let restMax = -Infinity;
    for (let i = 0; i < pf.length; i++) {
      const near = Math.abs(1200 * Math.log2(pf[i] / pf[top])) < 40 || pred.some((p) => Math.abs(1200 * Math.log2(pf[i] / p)) < 30);
      if (!near && prom[i] > restMax) restMax = prom[i];
    }
    const sole = prom[top] >= PITCH.solePartialProminenceDb && fLo1 <= pf[top] && pf[top] <= fHi1 &&
      (restMax === -Infinity || prom[top] - restMax >= PITCH.solePartialMarginDb);
    if (sole) {
      let explained = false;
      if (f0c !== null && score >= PITCH.minCoarseScore) {
        for (let n = 1; n <= 12; n++) {
          if (Math.abs(1200 * Math.log2(pf[top] / (n * f0c * Math.sqrt(1 + (Bc as number) * n * n)))) < 15) { explained = true; break; }
        }
      }
      if (!explained) { score = 1; f0c = pf[top] / Math.sqrt(1 + Bp); Bc = Bp; }
    }
  }
  if (f0c === null || score < PITCH.minCoarseScore) return empty(`no consistent partial series (best score ${score.toFixed(2)})`);

  // Assign the nearest peak to partial n within tol; it must be about as strong as the ones already found.
  const assign = (f0: number, B: number | null, n: number, tol: number, minProm: number): number | null => {
    const fm = sqrtShape(n, B) * f0;
    let bestJ = -1;
    for (let j = 0; j < pf.length; j++) {
      if (Math.abs(1200 * Math.log2(pf[j] / fm)) <= tol && prom[j] >= minProm && (bestJ < 0 || prom[j] > prom[bestJ])) bestJ = j;
    }
    return bestJ < 0 ? null : bestJ;
  };
  const fitOf = (ns: number[], fs: number[]): SeriesFit | null => (treble ? trebleFit(ns, fs, Bp, Blo, Bhi) : lsq(ns, fs, bMax));
  const minCount = treble ? 1 : 2;

  /**
   * The series and its fit, or null with fewer than 2 (treble: 1) partials. `seed`: [partial number, peak] pairs to
   * start from together, instead of from partial 1 upward (PIT-15).
   */
  const refine = (seed: ReadonlyArray<readonly [number, number]> = []) => {
    let f0 = f0c as number;
    let B: number | null = Bc;
    let ns: number[] = [], fs: number[] = [], ps: number[] = [];
    let sol: SeriesFit | null = null;
    let n = 1, misses = 0;
    if (seed.length > 0) {
      ns = seed.map(([k]) => k); fs = seed.map(([, j]) => pf[j]); ps = seed.map(([, j]) => prom[j]);
      sol = fitOf(ns, fs);
      if (sol === null) return null;
      f0 = sol.f0; B = sol.B; n = coarsePartials(Bc as number) + 1;
    }
    for (; n <= 80 && misses < PITCH.assignMaxMisses; n++) {
      if (sqrtShape(n, B) * f0 > fHi) break;
      const j = assign(f0, B, n, ns.length < 3 ? PITCH.assignTolFirstCents : PITCH.assignTolCents,
        ps.length >= 2 ? medianOf(ps) - PITCH.assignProminenceBelowMedianDb : 0);
      if (j === null) { misses++; continue; }
      ns.push(n); fs.push(pf[j]); ps.push(prom[j]);
      if (ns.length >= minCount) {
        const s = fitOf(ns, fs);
        // not a partial of this string: with it no possible B fits (PIT-12)
        if (s === null) { ns.pop(); fs.pop(); ps.pop(); misses++; continue; }
        f0 = s.f0; B = s.B; sol = s;
      } else {
        f0 = fs[0] / sqrtShape(n, B);
      }
      misses = 0;
    }
    if (sol === null) return null;

    // Final pass: re-assign every n with the final model (tight tolerance), three times.
    for (let pass = 0; pass < 3; pass++) {
      const ns2: number[] = [], fs2: number[] = [], ps2: number[] = [];
      for (let n2 = 1; n2 <= 80; n2++) {
        if (sqrtShape(n2, B) * f0 > fHi) break;
        const j = assign(f0, B, n2, PITCH.assignTolFinalCents, medianOf(ps) - PITCH.assignProminenceBelowMedianDb);
        if (j !== null) { ns2.push(n2); fs2.push(pf[j]); ps2.push(prom[j]); }
      }
      if (ns2.length < minCount) break;
      const s = fitOf(ns2, fs2);
      if (s === null) break;
      f0 = s.f0; B = s.B; sol = s;
      ns = ns2; fs = fs2; ps = ps2;
    }
    return { ns, fs, ps, sol };
  };

  let found = refine();
  if (!treble) {
    // PIT-15: when partial 1 is some cents off the series, B from partials 1-3 is false and the rest is not found. A fit
    // that lost most of the coarse series is made again from that whole series, and gives way when it has far fewer
    // partials (the rule of PIT-07).
    const seed: Array<readonly [number, number]> = [];
    for (let k = 1; k <= coarsePartials(Bc as number); k++) {
      const j = assign(f0c, Bc, k, PITCH.coarseTolCents, 0);
      if (j !== null) seed.push([k, j]);
    }
    const kept = found === null ? 0 : seed.filter(([k]) => (found as { ns: number[] }).ns.includes(k)).length;
    if (seed.length >= minCount && kept < PITCH.windowMinSupport * seed.length) {
      const other = refine(seed);
      if (other !== null && (found === null || found.ns.length < PITCH.windowMinSupport * other.ns.length)) found = other;
    }
  }
  if (found === null) return empty('fewer than 2 partials assigned');
  const { ns, fs, ps } = found;
  let { sol } = found;
  let B: number | null = sol.B;
  let assumed = false;
  if (treble) {
    sol = trebleFit(ns, fs, Bp, Blo, Bhi);
    B = sol.B; assumed = sol.assumed;
    // A clearly dominant peak below the highest assigned partial must be matched by the model.
    let top = 0;
    for (let i = 1; i < prom.length; i++) if (prom[i] > prom[top]) top = i;
    const matched = fs.some((f) => Math.abs(1200 * Math.log2(pf[top] / f)) < 15);
    if (!matched && prom[top] - Math.max(...ps) >= PITCH.unexplainedPeakDb) {
      return empty(`dominant peak at ${pf[top].toFixed(1)} Hz is not explained by the fit`);
    }
  }
  const f0 = sol.f0;
  const se = f0StandardError(sol, ns, fs);
  const [below, above] = (treble ? sol.reach : [0, 0]).map((r) => Math.hypot(r, PITCH.bPriorBandSigmas * (se ?? 0)));
  return {
    status: 'ok', reason: '', f0Hz: f0, B: B === null || assumed ? null : B, BAssumed: assumed ? B : null,
    centsDeviation: 1200 * Math.log2(f0 / f0Et), nPartials: ns.length, partialNumbers: ns, partialsHz: fs, nWindows: 0, windowF0Hz: [],
    f0SigmaCents: null, f0Estimated: assumed, f0LowHz: f0 * 2 ** (-below / 1200), f0HighHz: f0 * 2 ** (above / 1200),
  };
}

/**
 * Measure the model fundamental f0 and B of one piano note around its expected ET pitch `f0Et`. f0 and B are the
 * medians over overlapping 1-s windows (hop 0.25 s), each fitted independently; below the treble
 * only fits that explain enough partials count (PIT-07). With fewer than 3 usable windows (or a segment shorter
 * than 1.5 s) the best-supported single fit is returned (docs/deviations.md PIT-05), with an unknown sigma (PIT-10).
 */
export function measurePitch(
  segment: Samples, sr: number, f0Et: number, search: readonly [number, number] = PITCH.pitchSearchCents,
  /** The B this piano has at this key, when that is known (PIT-13): it takes the place of the treble's Young prior. */
  keyB: number | null = null,
): PitchFit {
  let fit = measureOnce(segment, sr, f0Et, search, keyB);
  if (fit.status !== 'ok') return fit;
  const win = Math.floor(PITCH.windowS * sr);
  const hop = Math.floor(PITCH.windowHopS * sr);
  if (segment.length < win + 2 * hop) return fit;
  let wf: PitchFit[] = [];
  for (let a = 0; a + win <= segment.length; a += hop) {
    const w = measureOnce(slice(segment, a, a + win), sr, f0Et, search, keyB);
    if (w.status === 'ok') wf.push(w);
  }
  if (!isTreble(f0Et)) {
    // PIT-07: a split unison can make a fit lock on to a false series with few partials; only well-supported fits vote.
    const best = [fit, ...wf].reduce((a, b) => (b.nPartials > a.nPartials ? b : a));
    const need = PITCH.windowMinSupport * best.nPartials;
    wf = wf.filter((w) => w.nPartials >= need);
    if (fit.nPartials < need) fit = { ...best };
  }
  fit.nWindows = wf.length;
  fit.windowF0Hz = wf.map((w) => w.f0Hz as number);
  if (wf.length < PITCH.minWindows) return fit;
  const f0 = medianOf(fit.windowF0Hz);
  const measured = wf.map((w) => w.B).filter((b): b is number => !!b);
  let B: number | null;
  fit.f0Estimated = fit.BAssumed !== null || 2 * wf.filter((w) => w.BAssumed !== null).length > wf.length;
  if (fit.BAssumed !== null) {
    const any = wf.map((w) => w.B || w.BAssumed).filter((b): b is number => !!b);
    B = any.length > 0 ? medianOf(any) : fit.BAssumed;
    fit.BAssumed = B;
    fit.B = null;
  } else {
    B = measured.length >= PITCH.minWindows ? medianOf(measured) : fit.B;
    fit.B = B;
  }
  // PIT-12: a median between two groups of windows is a pitch that no part of the sound has
  if (Math.min(...fit.windowF0Hz.map((hz) => Math.abs(1200 * Math.log2(hz / f0)))) > PITCH.windowMaxGapCents) {
    return empty('the parts of the recording give different pitches: more than one note sounds');
  }
  fit.f0Hz = f0;
  fit.centsDeviation = 1200 * Math.log2(f0 / f0Et);
  fit.f0SigmaCents = sigmaFromWindows(f0, wf);
  return fit;
}
