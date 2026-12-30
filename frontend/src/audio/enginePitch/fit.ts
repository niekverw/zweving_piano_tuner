import { PITCH } from './settings';

/** Result of a weighted fit of (f/n)^2 = a + b n^2 (engine _lsq / _treble_fit). */
export interface SeriesFit {
  f0: number;
  /** null: B not positive or not estimable, f0 fitted with B = 0. */
  B: number | null;
  /** true: B is the prior, not measured (treble with too few partials). */
  assumed: boolean;
  /** (f/n)^2 = a + b n^2 as fitted, the weight of each partial and the variance of a per unit residual variance. */
  a: number;
  b: number;
  weights: ArrayLike<number>;
  varA: number;
  /** Fitted parameters: 2 (f0 and B) or 1. */
  nPar: number;
  /** Treble (PIT-09): how far the central interval of the posterior of f0 over B reaches [below, above], cents. */
  reach: readonly [number, number];
}

const NO_REACH: readonly [number, number] = [0, 0];

const LN2 = Math.LN2;
/** d(cents) per relative change of y = (f/n)^2. */
const CENTS_PER_REL = ((1200 / LN2) * 0.5);

/**
 * Weighted least squares of y = (f_n/n)^2 = f0^2 (1 + B n^2), which is linear in n^2. A frequency error of
 * partial n gives s_y = 2 f s_f / n^2, and the scatter of measured partials is about the same in cents for
 * every n (engine PIT-05), so the weights are n^4 / f^4. f0 = sqrt(intercept), B = slope / intercept; null when B comes
 * out above `bMax` (PIT-12).
 */
export function lsq(n: readonly number[], f: readonly number[], bMax = Infinity): SeriesFit | null {
  const m = n.length;
  const y = new Float64Array(m);
  const w = new Float64Array(m);
  for (let i = 0; i < m; i++) {
    y[i] = (f[i] / n[i]) ** 2;
    w[i] = n[i] ** 4 / f[i] ** 4;
  }
  if (m >= 2) {
    let s0 = 0, s1 = 0, s2 = 0, t0 = 0, t1 = 0;
    for (let i = 0; i < m; i++) {
      const x = n[i] * n[i];
      s0 += w[i]; s1 += w[i] * x; s2 += w[i] * x * x;
      t0 += w[i] * y[i]; t1 += w[i] * x * y[i];
    }
    const det = s0 * s2 - s1 * s1;
    if (det !== 0 && Number.isFinite(det)) {
      const a = (s2 * t0 - s1 * t1) / det;
      const b = (s0 * t1 - s1 * t0) / det;
      if (a > 0 && b > bMax * a) return null;
      if (a > 0 && b > 0) return { f0: Math.sqrt(a), B: b / a, assumed: false, a, b, weights: w, varA: s2 / det, nPar: 2, reach: NO_REACH };
    } else if (!Number.isFinite(det) || det === 0) {
      return null;
    }
  }
  let sw = 0, swy = 0;
  for (let i = 0; i < m; i++) { sw += w[i]; swy += w[i] * y[i]; }
  const a = swy / sw;
  return a > 0 ? { f0: Math.sqrt(a), B: null, assumed: false, a, b: 0, weights: w, varA: 1 / sw, nPar: 1, reach: NO_REACH } : null;
}

/** Standard error of f0 (cents) from the residuals of the fit; null when the fit leaves none. */
export function f0StandardError(fit: SeriesFit, n: readonly number[], f: readonly number[]): number | null {
  if (n.length <= fit.nPar) return null;
  let rss = 0;
  for (let i = 0; i < n.length; i++) rss += fit.weights[i] * ((f[i] / n[i]) ** 2 - (fit.a + fit.b * n[i] * n[i])) ** 2;
  return (CENTS_PER_REL * Math.sqrt(Math.max(fit.varA * (rss / Math.max(n.length - fit.nPar, 1)), 0))) / fit.a;
}

/** numpy.interp: linear between the points (xp ascending), held at the ends. */
function interp(x: number, xp: readonly number[], fp: readonly number[]): number {
  if (x <= xp[0]) return fp[0];
  for (let i = 1; i < xp.length; i++) {
    if (x <= xp[i]) return fp[i - 1] + ((fp[i] - fp[i - 1]) * (x - xp[i - 1])) / (xp[i] - xp[i - 1]);
  }
  return fp[fp.length - 1];
}

/**
 * [below, above], both >= 0: how far from 0 the central part of a weighted sample reaches that holds as much as
 * +-bPriorBandSigmas holds of a normal distribution (engine _central_interval).
 */
function centralInterval(values: readonly number[], weights: readonly number[]): [number, number] {
  const order = Array.from(values.keys()).sort((i, j) => values[i] - values[j]);
  const sorted = order.map((i) => values[i]);
  let sum = 0;
  const middle = order.map((i) => { sum += weights[i]; return sum - weights[i] / 2; });
  const lo = interp(PITCH.intervalTail, middle, sorted);
  const hi = interp(1 - PITCH.intervalTail, middle, sorted);
  return [Math.max(-lo, 0), Math.max(hi, 0)];
}

/**
 * Treble note: f0 and B by MAP. B is bounded by the Young prior (engine PIT-06): minimise
 * sum (r_i / scatter)^2 + (ln(B/Bp) / sigma_B)^2 over a grid of B, with a = f0^2 in closed form for each B. With
 * at least `trebleMinPartialsForB` partials a free fit inside the plausible band is kept.
 */
export function trebleFit(n: readonly number[], f: readonly number[], Bp: number, Blo: number, Bhi: number): SeriesFit {
  if (n.length >= PITCH.trebleMinPartialsForB) {
    const sol = lsq(n, f);
    if (sol && sol.B !== null && sol.B >= Blo && sol.B <= Bhi) return sol;
  }
  const sB = Math.log(PITCH.bRangeFactor) / PITCH.bPriorBandSigmas;
  const m = n.length;
  const y = n.map((nn, i) => (f[i] / nn) ** 2);
  let bestJ = Infinity, bestA = 0, bestB = Bp;
  const GRID = 141;
  const gridJ: number[] = [], gridA: number[] = [];
  for (let k = 0; k < GRID; k++) {
    const lnB = Math.log(Bp) + (-3.5 + (7 * k) / (GRID - 1));
    const B = Math.exp(lnB);
    let num = 0, den = 0;
    for (let i = 0; i < m; i++) {
      const g = (1 + B * n[i] * n[i]) / y[i];
      num += g; den += g * g;
    }
    const a = num / den;
    let rr = 0;
    for (let i = 0; i < m; i++) {
      const g = 1 + B * n[i] * n[i];
      const r = (CENTS_PER_REL * (y[i] - a * g)) / y[i];
      rr += r * r;
    }
    const J = rr / PITCH.partialScatterCents ** 2 + ((lnB - Math.log(Bp)) / sB) ** 2;
    gridJ.push(J); gridA.push(a);
    if (J < bestJ) { bestJ = J; bestA = a; bestB = B; }
  }
  const pw = gridJ.map((J) => Math.exp(-(J - bestJ) / 2));
  const total = pw.reduce((s, v) => s + v, 0);
  const reach = centralInterval(gridA.map((a) => 600 * Math.log2(a / bestA)), pw.map((v) => v / total));
  const weights = y.map((v) => 1 / v ** 2);
  let den = 0;
  for (let i = 0; i < m; i++) den += weights[i] * (1 + bestB * n[i] * n[i]) ** 2;
  return { f0: Math.sqrt(bestA), B: bestB, assumed: m < PITCH.trebleMinPartialsForB, a: bestA, b: bestA * bestB, weights, varA: 1 / den, nPar: 1, reach };
}

/** Assumed B for a note of expected fundamental f0Et (Young 1952 treble trend). */
export function bPrior(f0Et: number): number {
  const midi = 69 + 12 * Math.log2(f0Et / 440);
  return PITCH.bPriorMidi60 * PITCH.bPriorOctaveFactor ** ((midi - 60) / 12);
}

/** How many partials the coarse search looks at for a given B (engine _coarse_partials). */
export const coarsePartials = (B: number): number => Math.min(10, Math.max(2, Math.floor(Math.sqrt(0.08 / B))));

/**
 * Coarse grid search over (f0 offset, B): the best share of peak weight that lies within the tolerance of a
 * model partial (engine _coarse_search). Peaks must be sorted by frequency.
 */
export function coarseSearch(
  pf: Float64Array,
  w: Float64Array,
  f0Et: number,
  centsRange: readonly [number, number],
  bRange: readonly [number, number] | null,
  tolCents: number,
  bMax = Infinity,
): { score: number; f0: number | null; B: number | null } {
  const order = Array.from(pf.keys()).sort((a, b) => pf[a] - pf[b]);
  const P = order.length;
  const logPf = new Float64Array(P);
  const wt = new Float64Array(P);
  const freq = new Float64Array(P);
  order.forEach((o, i) => { freq[i] = pf[o]; logPf[i] = Math.log2(pf[o]); wt[i] = w[o]; });

  const Bs: number[] = [];
  const [bLo, bHi] = bRange ?? [2e-5, 4e-2];
  const nB = bRange ? 5 : 22;
  for (let i = 0; i < nB; i++) {
    const B = Math.exp(Math.log(bLo) + ((Math.log(bHi) - Math.log(bLo)) * i) / (nB - 1));
    if (B <= bMax) Bs.push(B);
  }

  let best = { score: -1, f0: null as number | null, B: null as number | null };
  const stages: Array<{ step: number; first: boolean }> = [{ step: 4, first: true }, { step: 1, first: false }];
  for (const { step, first } of stages) {
    let cs: number[];
    let Bgrid: number[];
    if (first) {
      const [c0, c1] = centsRange;
      const count = Math.ceil((c1 + 0.1 - c0) / step);
      cs = Array.from({ length: count }, (_, i) => c0 + i * step);
      Bgrid = Bs;
    } else {
      const c0 = 1200 * Math.log2((best.f0 as number) / f0Et);
      const count = Math.ceil((c0 + 4.1 - (c0 - 4)) / step);
      cs = Array.from({ length: count }, (_, i) => c0 - 4 + i * step);
      const bb = best.B as number;
      Bgrid = [...Bs].sort((a, b) => Math.abs(Math.log(a / bb)) - Math.abs(Math.log(b / bb))).slice(0, 3);
    }
    for (const B of Bgrid) {
      const nmax = coarsePartials(B);
      const shapeLog = new Float64Array(nmax);
      for (let j = 0; j < nmax; j++) { const nn = j + 1; shapeLog[j] = Math.log2(nn * Math.sqrt(1 + B * nn * nn)); }
      let bestK = -1, bestScore = -Infinity;
      for (let k = 0; k < cs.length; k++) {
        const base = Math.log2(f0Et) + cs[k] / 1200;
        const limit = f0Et * 2 ** (cs[k] / 1200) * 2 ** shapeLog[nmax - 1] * 1.02;
        const matchedN = new Uint8Array(nmax);
        let num = 0, den = 1e-9;
        for (let i = 0; i < P; i++) {
          let hit = false;
          for (let j = 0; j < nmax; j++) {
            if (Math.abs(1200 * (logPf[i] - (base + shapeLog[j]))) < tolCents) { hit = true; matchedN[j] = 1; }
          }
          if (freq[i] <= limit) { den += wt[i]; if (hit) num += wt[i]; }
        }
        let matched = 0;
        for (let j = 0; j < nmax; j++) matched += matchedN[j];
        const score = num / den - 0.15 * (1 - matched / nmax);
        if (score > bestScore) { bestScore = score; bestK = k; }
      }
      if (bestScore > best.score) best = { score: bestScore, f0: f0Et * 2 ** (cs[bestK] / 1200), B };
    }
  }
  return best;
}
