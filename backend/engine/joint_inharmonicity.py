"""
Joint F0 + Inharmonicity Estimation
====================================
SOURCE: this file is adapted from the work of Beici Liang,
    https://github.com/beiciliang/estimate-f0-inharmonicity (estimate-f0-inharmonicity.py)
From that program: the noise level, the order and form of the updates, the frequency step of 2 Hz and the limit on partials.
Changed here (docs/deviations.md NMF-02): each partial's peak is placed at its own frequency instead of on the nearest bin,
a Hann window instead of Hamming, bins counted from 0, one peak width, and the start is the pitch and B already measured
instead of a table.  `measure_joint` is ours.  Made faster.
Terms: that repository names no license; its README says "Feel free to use it if it's useful for your
piano-related projects."  The GPL of this project covers our changes, not the original code.

Based on: Rigaud, David, Daudet (2013) JASA 133(5), "A parametric model and estimation techniques for the
inharmonicity and tuning of the piano", section III, for one isolated note.

NMF with the Kullback-Leibler divergence: the spectrum of 500 ms is modelled as up to 30 partials, each a Hann peak with its own
amplitude and frequency; a penalty pulls the frequencies towards f_n = n f0 sqrt(1 + B n^2), and f0 and B are fitted together.
"""
from __future__ import annotations

from math import log

import numba as nb
import numpy as np
from numpy.lib.stride_tricks import sliding_window_view

from .settings import MeasurementSettings

FRAME_S = 0.5                 # 500 ms, sec. IV
PENALTY = (0.125, 5e-3)       # sec. III: up to iteration 100, and after it
EPS = np.finfo(float).eps


def _noise_level_estimation(X: np.ndarray, fR: float, fb: float = 300.0) -> np.ndarray:
    """Noise level (Rayleigh distribution, running median over 300 Hz)."""
    half = int(round(fb / 2 / fR))
    padded = np.pad(X, half, constant_values=np.nan)
    med = np.nanmedian(sliding_window_view(padded, 2 * half + 1), axis=1)
    return med / (log(4) ** 0.5) * (-2 * log(1e-4)) ** 0.5


def _main_lobe(x: np.ndarray) -> tuple[np.ndarray, np.ndarray]:
    """(g(x), -g'(x) / x): main lobe of the Hann window, x = distance from the peak times the length of the frame; 0 from |x| = 2."""
    x = np.maximum(np.abs(x), 1e-4)
    x = np.where(np.abs(x - 1) < 1e-4, 1 + 1e-4, x)          # both formulas are 0/0 at 0 and at 1
    d = np.pi * x * (1 - x ** 2)
    s = np.sin(np.pi * x)
    g = s / d
    slope = (s * np.pi * (1 - 3 * x ** 2) - np.pi * np.cos(np.pi * x) * d) / d ** 2 / x
    inside = x < 2
    return np.where(inside, np.maximum(g, 0), 0.0), np.where(inside, np.maximum(slope, 0), 0.0)


@nb.njit(cache=True)
def _fit_law(n, f, B, f0):
    """B and f0 from the partials above the noise (Eqs. 19-20, 27-28): 30 times f0, each followed by 20 steps of B."""
    for _ in range(30):
        u = 1 + B * n ** 2
        f0 = (f * n * np.sqrt(u)).sum() / (n ** 2 * u).sum()
        for _ in range(20):
            B = B * (n ** 3 * f / np.sqrt(1 + B * n ** 2)).sum() / (f0 * (n ** 4).sum())
    return B, f0


def estimate_joint(
    segment: np.ndarray,
    sr: int,
    f0_start: float,
    B_start: float,
    n_partials: int = 30,
    fR: float = 2.0,
    n_iter: int = MeasurementSettings().nmf_iterations,
) -> tuple[float, float, np.ndarray, np.ndarray]:
    """
    Joint estimation of f0 and B from a quasi-steady-state piano note segment.

    Parameters
    ----------
    segment    : mono audio array (quasi-steady-state; the first 0.5 s is used)
    sr         : sample rate (must be 44100)
    f0_start   : f0 in Hz to start from
    B_start    : B to start from
    n_partials : number of partials to track (default 30)
    fR         : frequency resolution in Hz/bin (default 2.0)
    n_iter     : NMF iterations (default 150)

    Returns
    -------
    f0_hz      : estimated fundamental frequency (Hz)
    B          : estimated inharmonicity coefficient
    partials_hz: array of partial frequencies (Hz)
    amplitudes : array of partial amplitudes (largest 1)
    """
    assert sr == 44100, "Joint estimator requires sr=44100"
    frame_len = int(sr * FRAME_S)
    frame = np.zeros(frame_len)
    frame[:len(segment[:frame_len])] = segment[:frame_len]
    K = int(round(sr / fR / 3))
    X = np.abs(np.fft.rfft(frame * np.hanning(frame_len), int(sr / fR)))[:K]
    X = X / max(X.max(), EPS)
    NL = _noise_level_estimation(X, fR)

    f0, B = f0_start / fR, float(B_start)                       # frequencies are counted in bins
    n = np.arange(1, n_partials + 1, dtype=float)
    f = n * f0 * np.sqrt(1 + B * n ** 2)
    n, f = n[f < K - 200], f[f < K - 200]
    a = np.ones(len(n))
    width = fR * FRAME_S                                        # one bin, in units of 1 / frame length
    reach = int(np.ceil(2 / width)) + 1
    offsets = np.arange(-reach, reach + 1)

    for it in range(1, n_iter + 1):
        k = np.clip(np.rint(f).astype(int)[:, None] + offsets, 0, K - 1)    # the bins under each peak
        fn = f[:, None]
        g, dg = _main_lobe((k - fn) * width)

        def ratio():                                            # spectrum / model, at those bins
            V = np.bincount(k.ravel(), (g * a[:, None]).ravel(), K) + EPS
            return X[k] / V[k]

        a = np.maximum(a * (g * ratio()).sum(1) / np.maximum(g.sum(1), EPS), 1e-12)                     # Eq. 17
        r = ratio()
        lam = PENALTY[0] if it <= 100 else PENALTY[1]
        dg = dg * width ** 2
        P = a * (dg * (k + fn * r)).sum(1) + lam * 2 * f                                                # Eqs. 18, 23-26
        Q = a * (dg * (k * r + fn)).sum(1) + lam * 2 * n * f0 * np.sqrt(1 + B * n ** 2)
        f = f * Q / P

        above = a > NL[np.clip(np.rint(f).astype(int), 0, K - 1)]
        if above.sum() >= 2:
            B, f0 = _fit_law(n[above], f[above], B, f0)

    return float(f0) * fR, float(B), f * fR, a / max(a.max(initial=0.0), EPS)


def measure_joint(segment: np.ndarray, sr: int, f0_hz: float, B: float, n_partials: int,
                  cfg: MeasurementSettings) -> tuple[float, float, np.ndarray, np.ndarray] | None:
    """`estimate_joint` started above and below the B already measured, the first partial in the same place: the mean of the two
    when they agree, None when they don't.  A B that stays near its start measures nothing (ours, NMF-05)."""
    runs = []
    for start in (B * cfg.nmf_start_factor, B / cfg.nmf_start_factor):
        runs.append(estimate_joint(segment, sr, f0_hz * np.sqrt((1 + B) / (1 + start)), start, n_partials, n_iter=cfg.nmf_iterations))
    one, two = runs
    if min(one[1], two[1]) <= 0 or abs(np.log(one[1] / two[1])) > cfg.nmf_agreement:
        return None
    size = min(len(one[2]), len(two[2]))
    return (float(np.sqrt(one[0] * two[0])), float(np.sqrt(one[1] * two[1])), (one[2][:size] + two[2][:size]) / 2,
            (one[3][:size] + two[3][:size]) / 2)
