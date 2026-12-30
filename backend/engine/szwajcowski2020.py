"""Szwajcowski and Pilch (2020), "Optimization of piano tuning by means of spectral entropy minimization", Applied Acoustics
166, 107359: section 4, step by step.

Every pitch class (all A's, all C's, ...) is tuned on its own, so only octaves count.
1. Hann window, spectrum normalised by the length and squared (Eq. 4), 1-cent bins centred on 25 Hz * 2^(m/1200), m = 0..10165, 100 zeros
   on both sides, first partial on equal temperament, smoothed with a Gaussian of 35 cents width and 5 cents sigma (4.2).
2. Objective (4.3): shift, add the spectra, 10 log10(I / 1e-12) plus A-weighting, negative values removed, normalised;
   Shannon entropy divided by the log of the number of bins.  The paper chose 1e-12 for its own recordings; `reference_for`
   puts it as far below other recordings.
3. Particle swarm (4.4): 30 particles, integer cents, stops after 30 iterations without improvement; octave 4 stays at 0; the
   other octaves stay inside Table 1.  Repeated until three results agree within 2 cents at every note; the one with the
   lowest entropy counts (4.6).
4. The top notes (from A7) are left out; their first partial is put on the second partial of the note an octave lower (4.6).

What the paper leaves open is in docs/deviations.md, ENT-20.  Table 1 was chosen by the authors for one small upright."""
from __future__ import annotations

import math
from statistics import median

import numba as nb
import numpy as np
from scipy.ndimage import correlate1d

from .entropy import a_weight_db, load_mono, log_bins
from .settings import Szwajcowski2020Settings


def limits_for_midi(m: int, cfg: Szwajcowski2020Settings) -> tuple[int, int]:
    """Table 1 by scientific octave: A0-B0 = 0, C1-B1 = 1, ..., C4-B4 = 4."""
    return cfg.octave_limits[min(len(cfg.octave_limits) - 1, max(0, m // 12 - 1))]


def padded_a_weight(cfg: Szwajcowski2020Settings) -> np.ndarray:
    return a_weight_db(cfg.bin_fmin_hz * 2.0 ** ((np.arange(cfg.n_bins + 2 * cfg.pad_bins) - cfg.pad_bins) / 1200.0))


def smooth_spectrum(y: np.ndarray, sr: int, f1_cents: float, cfg: Szwajcowski2020Settings) -> np.ndarray:
    power = np.abs(np.fft.rfft(y * np.hanning(len(y))) / len(y)) ** 2
    bins = np.pad(log_bins(power, len(y) / sr, f1_cents, cfg.bin_fmin_hz, cfg.n_bins), cfg.pad_bins)
    half = cfg.gauss_width_cents // 2
    g = np.exp(-0.5 * (np.arange(-half, half + 1) / cfg.gauss_sigma_cents) ** 2)
    return correlate1d(bins, g / g.sum(), mode="constant")


def reference_for(peaks: list[float], cfg: Szwajcowski2020Settings) -> float:
    """The reference level for recordings with these peaks: one for the whole piano, so loud and soft notes keep their balance
    (ENT-20)."""
    return cfg.reference_level * (median(peaks) / cfg.reference_peak) ** 2


@nb.njit(cache=True)
def objective(dev, S, a_weight, reference):
    """Normalised spectral entropy of the summed level spectrum for deviations `dev` (rounded to integer cents)."""
    K, N = S.shape
    summed = np.zeros(N)
    for k in range(K):                                         # circular shift over the zero padding
        d = int(np.rint(dev[k])) % N
        for j in range(N - d):
            summed[j + d] += S[k, j]
        for j in range(d):
            summed[j] += S[k, N - d + j]
    total = h = 0.0
    for j in range(N):
        s = summed[j]
        if s > 0:
            level = 10.0 * math.log10(s / reference) + a_weight[j]
            if level > 0:
                total += level
                h += level * math.log(level)
    return (math.log(total) - h / total) / math.log(N) if total > 0 else 1.0


@nb.njit(cache=True)
def particle_swarm(S, a_weight, reference, lo, hi, seed, particles, stall, inertia, damping, personal, social, vmax_share):
    """The loop of the Yarpiz MATLAB script the paper cites: velocity limit, mirrored velocity at a bound, damped inertia."""
    np.random.seed(seed)
    K = len(lo)
    vmax = vmax_share * (hi - lo)
    X, V, cost = np.empty((particles, K)), np.zeros((particles, K)), np.empty(particles)
    for i in range(particles):
        for k in range(K):
            X[i, k] = lo[k] + (hi[k] - lo[k]) * np.random.rand()
        cost[i] = objective(X[i], S, a_weight, reference)
    best_x = X.copy()
    b = int(np.argmin(cost))
    top_x, top = best_x[b].copy(), cost[b]
    since = 0
    while since < stall:
        improved = False
        for i in range(particles):
            for k in range(K):
                v = (inertia * V[i, k] + personal * np.random.rand() * (best_x[i, k] - X[i, k])
                     + social * np.random.rand() * (top_x[k] - X[i, k]))
                v = min(max(v, -vmax[k]), vmax[k])
                x = X[i, k] + v
                if x < lo[k] or x > hi[k]:
                    v = -v
                V[i, k] = v
                X[i, k] = min(max(x, lo[k]), hi[k])
            c = objective(X[i], S, a_weight, reference)
            if c < cost[i]:
                cost[i] = c
                best_x[i] = X[i]
                if c < top:
                    top = c
                    top_x = X[i].copy()
                    improved = True
        inertia *= damping
        since = 0 if improved else since + 1
    return np.rint(top_x), top


def tune_pitch_class(S: np.ndarray, limits: np.ndarray, reference: float, seed: int,
                     cfg: Szwajcowski2020Settings) -> tuple[np.ndarray, float, bool, int]:
    """(deviations, entropy, three runs agreed?, runs): swarm runs until three agree within `agree_cents` at every note."""
    a_weight = padded_a_weight(cfg)
    lo, hi = limits[:, 0].astype(float), limits[:, 1].astype(float)
    runs: list[tuple[float, np.ndarray]] = []
    for i in range(cfg.max_runs):
        d, h = particle_swarm(S, a_weight, reference, lo, hi, seed + i, cfg.particles, cfg.stall_iterations,
                              cfg.inertia, cfg.inertia_damping, cfg.personal_weight, cfg.social_weight, cfg.velocity_share)
        runs.append((h, d))
        for _, centre in runs:                 # a set of three in which every pair agrees
            near = [r for r in runs if np.abs(r[1] - centre).max() <= cfg.agree_cents]
            for a in range(len(near)):
                for b in range(a):
                    trio = (near[a], near[b], (h, d))
                    if near[a] is runs[-1] or near[b] is runs[-1]:
                        continue
                    if all(np.abs(p[1] - q[1]).max() <= cfg.agree_cents for p in trio for q in trio):
                        best = min(trio, key=lambda r: r[0])
                        return best[1], best[0], True, len(runs)
    best = min(runs, key=lambda r: r[0])
    return best[1], best[0], False, len(runs)


def tune(wav_paths: dict[int, str], f1_cents: dict[int, float], B: dict[int, float], seed: int,
         cfg: Szwajcowski2020Settings) -> tuple[dict[int, float], dict]:
    """{midi: deviation of the FIRST PARTIAL from equal temperament in cents}, info.  B places the notes from A7 up."""
    out: dict[int, float] = {}
    info: dict = {"entropy_by_pitch_class": {}, "not_agreed": [], "no_octave_partner": [], "at_limit": [], "from_partials": []}
    spectra, peaks = {}, []
    for m in sorted(f1_cents):
        if m < cfg.top_midi:
            y, sr = load_mono(wav_paths[m])
            spectra[m] = smooth_spectrum(y, sr, f1_cents[m], cfg)
            peaks.append(float(np.abs(y).max()))
    reference = reference_for(peaks, cfg) if peaks else cfg.reference_level
    for pc in range(12):
        midis = [m for m in spectra if m % 12 == pc]
        if len(midis) < 2:
            info["no_octave_partner"] += midis
            continue
        S = np.stack([spectra[m] for m in midis])
        limits = np.array([limits_for_midi(m, cfg) for m in midis])
        dev, h, agreed, runs = tune_pitch_class(S, limits, reference, seed, cfg)
        out.update({m: float(d) for m, d in zip(midis, dev)})
        info["entropy_by_pitch_class"][pc] = {"entropy": round(float(h), 6), "runs": runs}
        if not agreed:
            info["not_agreed"] += midis
        info["at_limit"] += [m for m, d, (a, b) in zip(midis, dev, limits) if a < b and d in (a, b)]
    for m in sorted(f1_cents):
        if m >= cfg.top_midi and m - 12 in out:
            out[m] = out[m - 12] + 600.0 * math.log2((1 + 4 * B[m - 12]) / (1 + B[m - 12]))
            info["from_partials"].append(m)
    return out, info
