# PFD Inharmonicity Estimation
# Source: Rauhala, Lehtonen, Välimäki (2007) JASA 121(5)
# Written from the paper (docs/literature/rauhala2007-pfd.md); not from its authors' Matlab script, which is online
# (https://research.spa.aalto.fi/publications/papers/icmc07-pfd/).  Departures: docs/deviations.md PFD-01..04

"""
Partial Frequency Deviation (PFD) Inharmonicity Estimation Algorithm
=====================================================================
Based on: Rauhala, Lehtonen, Välimäki (2007)
"Fast automatic inharmonicity estimation algorithm"
J. Acoust. Soc. Am., vol. 121, no. 5, pp. EL184-EL189

Inharmonicity model (Fletcher et al., 1962):
    f_k = k * f0 * sqrt(1 + B * k^2)

where:
    k   = partial number
    f0  = nominal fundamental frequency (ideal nondispersive string)
    B   = inharmonicity coefficient
"""

import numpy as np
from numpy import blackman


# ---------------------------------------------------------------------------
# Core formula
# ---------------------------------------------------------------------------

def partial_frequency(k, f0, B):
    """
    Compute the k-th inharmonic partial frequency.

    Parameters
    ----------
    k  : int or array-like  — partial number(s)
    f0 : float              — fundamental frequency (Hz)
    B  : float              — inharmonicity coefficient

    Returns
    -------
    float or ndarray — partial frequency in Hz
    """
    k = np.asarray(k, dtype=float)
    return k * f0 * np.sqrt(1.0 + B * k ** 2)


# ---------------------------------------------------------------------------
# Step 1 – Spectrum computation
# ---------------------------------------------------------------------------

def compute_spectrum(signal, fs, n_fft=2**16):
    """
    Compute the magnitude spectrum of a signal using a Blackman window.

    Parameters
    ----------
    signal : ndarray  — input audio samples
    fs     : int      — sample rate (Hz)
    n_fft  : int      — FFT size after zero-padding (paper uses 2^16)

    Returns
    -------
    freqs      : ndarray — frequency bin centres (Hz)
    magnitudes : ndarray — magnitude spectrum
    """
    x = signal[:n_fft].copy()
    window = blackman(len(x))
    x = x * window
    X = np.fft.rfft(x, n=n_fft)
    magnitudes = np.abs(X)
    freqs = np.fft.rfftfreq(n_fft, d=1.0 / fs)
    return freqs, magnitudes


# ---------------------------------------------------------------------------
# Step 2 – Estimate f1 via FFT peak + parabolic interpolation
# ---------------------------------------------------------------------------

def estimate_f1(freqs, magnitudes, f_min, f_max):
    """
    Estimate the first partial frequency by finding the highest-amplitude
    peak within [f_min, f_max] and refining with three-point parabolic
    interpolation.

    Parameters
    ----------
    freqs      : ndarray — frequency axis (Hz)
    magnitudes : ndarray — magnitude spectrum
    f_min      : float   — lower search bound (Hz)
    f_max      : float   — upper search bound (Hz)

    Returns
    -------
    f1 : float — estimated first partial frequency (Hz)
    """
    mask = (freqs >= f_min) & (freqs <= f_max)
    indices = np.where(mask)[0]
    local_mags = magnitudes[indices]
    peak_local = np.argmax(local_mags)
    peak_idx = indices[peak_local]

    # Three-point parabolic interpolation
    if 0 < peak_idx < len(magnitudes) - 1:
        alpha = magnitudes[peak_idx - 1]
        beta  = magnitudes[peak_idx]
        gamma = magnitudes[peak_idx + 1]
        denom = alpha - 2 * beta + gamma
        if abs(denom) > 1e-12:
            delta = 0.5 * (alpha - gamma) / denom
        else:
            delta = 0.0
        df = freqs[1] - freqs[0]
        f1 = freqs[peak_idx] + delta * df
    else:
        f1 = freqs[peak_idx]

    return f1


# ---------------------------------------------------------------------------
# Step 3 – Select prominent spectral peaks (subband reduction)
# ---------------------------------------------------------------------------

def select_prominent_peaks(freqs, magnitudes, f1, k_max, peaks_per_band=10):
    """
    Reduce candidate peaks by dividing the spectrum into subbands of
    width 5*f1 and keeping the top `peaks_per_band` from each.

    Parameters
    ----------
    freqs          : ndarray — frequency axis (Hz)
    magnitudes     : ndarray — magnitude spectrum
    f1             : float   — first partial frequency
    k_max          : int     — maximum partial number
    peaks_per_band : int     — peaks to keep per subband (paper: 10)

    Returns
    -------
    peak_freqs : ndarray — selected peak frequencies (Hz)
    peak_mags  : ndarray — corresponding magnitudes
    """
    band_width = 5.0 * f1
    f_max_search = k_max * f1 * 2
    n_bands = int(np.ceil(f_max_search / band_width))

    selected_freqs, selected_mags = [], []

    for b in range(n_bands):
        lo = b * band_width
        hi = lo + band_width
        mask = (freqs >= lo) & (freqs < hi)
        band_freqs = freqs[mask]
        band_mags  = magnitudes[mask]
        if len(band_mags) == 0:
            continue
        # the paper keeps the ten highest PEAKS of each sub-band; the first version kept the ten highest BINS,
        # which are all the neighbours of the strongest peak (see docs/deviations.md PFD-01)
        loc = np.where((band_mags[1:-1] > band_mags[:-2]) & (band_mags[1:-1] >= band_mags[2:]))[0] + 1
        if len(loc) == 0:
            loc = np.array([int(np.argmax(band_mags))])
        top_n = min(peaks_per_band, len(loc))
        top_idx = loc[np.argsort(band_mags[loc])[-top_n:]]
        selected_freqs.append(band_freqs[top_idx])
        selected_mags.append(band_mags[top_idx])

    if not selected_freqs:
        return np.array([]), np.array([])

    return np.concatenate(selected_freqs), np.concatenate(selected_mags)


# ---------------------------------------------------------------------------
# Step 4 – Compute partial frequency deviations D_k
# ---------------------------------------------------------------------------

def compute_deviations(B_hat, f1, peak_freqs, peak_mags, k_max, delta_f_factor=0.4):
    """
    For each partial k in [1, k_max], find the highest-amplitude peak within
    [f_hat_k - delta_f, f_hat_k + delta_f] and compute D_k = f_hat_k - f_k.

    Note: f0 is derived from f1 via  f0 = f1 / sqrt(1 + B)  so no separate
    fundamental frequency estimation is needed.

    Parameters
    ----------
    B_hat         : float   — current inharmonicity estimate
    f1            : float   — first partial frequency (Hz)
    peak_freqs    : ndarray — candidate peak frequencies (Hz)
    peak_mags     : ndarray — candidate peak magnitudes
    k_max         : int     — maximum partial index
    delta_f_factor: float   — search half-width as multiple of f1 (paper: 0.4)

    Returns
    -------
    D : ndarray, shape (k_max,) — deviation D_k; NaN where no peak found
    """
    # Derive theoretical f0 from the observed f1
    f0 = f1 / np.sqrt(1.0 + B_hat)

    delta_f = delta_f_factor * f1
    D = np.full(k_max, np.nan)

    for k in range(1, k_max + 1):
        f_hat_k = partial_frequency(k, f0, B_hat)
        mask = (peak_freqs >= f_hat_k - delta_f) & (peak_freqs <= f_hat_k + delta_f)
        candidates = peak_freqs[mask]
        cand_mags  = peak_mags[mask]
        if len(candidates) == 0:
            continue
        best = np.argmax(cand_mags)
        D[k - 1] = f_hat_k - candidates[best]

    return D


# ---------------------------------------------------------------------------
# Step 5 – Determine trend of the deviation curve
# ---------------------------------------------------------------------------

def deviation_trend(D):
    """
    Determine the overall sign of the D_k trend.
    Positive trend = more adjacent differences are positive than negative.

    Implements: sign( sum_{k=2}^{K_max} sign(D_{k+1} - D_k) )

    Parameters
    ----------
    D : ndarray — deviation values (may contain NaN)

    Returns
    -------
    trend : int — +1, -1, or 0
    """
    valid = D[~np.isnan(D)]
    if len(valid) < 2:
        return 0
    diffs = np.diff(valid)
    n_pos = np.sum(diffs > 0)
    n_neg = np.sum(diffs < 0)
    if n_pos > n_neg:
        return 1
    elif n_neg > n_pos:
        return -1
    return 0


# ---------------------------------------------------------------------------
# Main B estimation loop
# ---------------------------------------------------------------------------

def estimate_B(f1, peak_freqs, peak_mags, k_max=50,
               B_init=1e-4, max_iter=40, delta_stop=1e-4):
    """
    Iterative inharmonicity coefficient estimation (PFD algorithm core).

    At each iteration:
      1. Compute D_k with current B_hat
      2. Determine trend of D_k
      3. Modify B_hat by multiplying with 10^(sign * |delta|)
      4. If trend reverses, halve delta  (binary search-like convergence)

    Stop when: iteration count >= max_iter  OR  |delta| < delta_stop

    Parameters
    ----------
    f1         : float   — first partial frequency (Hz)
    peak_freqs : ndarray — candidate peak frequencies
    peak_mags  : ndarray — candidate peak magnitudes
    k_max      : int     — number of partials (paper: 50)
    B_init     : float   — initial B (paper: 1e-4)
    max_iter   : int     — max iterations (paper: 40)
    delta_stop : float   — convergence threshold for delta (paper: 1e-4)

    Returns
    -------
    B_hat : float — estimated inharmonicity coefficient
    """
    B_hat = B_init
    delta = 1.0          # initial adaptive step-size
    prev_trend = None
    reason = "max_iter"

    for _ in range(max_iter):
        if abs(delta) < delta_stop:
            reason = "step_below_stop"
            break

        D = compute_deviations(B_hat, f1, peak_freqs, peak_mags, k_max)
        trend = deviation_trend(D)

        if trend == 0:
            # equal numbers of rising and falling steps = the balance point the iteration is looking for
            # (it used to be reported as "not converged", which flagged 53% of accurate notes)
            reason = "trend_balanced"
            break

        # Reverse detected → halve step size
        if prev_trend is not None and trend != prev_trend:
            delta /= 2.0

        # Negative trend → B underestimated → increase B
        # Positive trend → B overestimated  → decrease B
        sign = -1 if trend > 0 else 1
        B_hat = B_hat * (10 ** (sign * abs(delta)))
        B_hat = max(B_hat, 1e-12)   # keep strictly positive

        prev_trend = trend

    estimate_B.last_info = {"stop_reason": reason, "final_step": float(abs(delta))}
    return B_hat, reason != "max_iter"


# ---------------------------------------------------------------------------
# Optional: f1 refinement loop
# ---------------------------------------------------------------------------

def refine_f1(f1_init, freqs, magnitudes, B_hat, k_max=50,
              mu_init=0.005, max_iter=100, mu_stop=1e-5):
    """
    Refine f1 by examining the convexity / concavity of D_k.

    - Convex D_k (positive average of first half) -> increase f1
    - Concave D_k                                  -> decrease f1

    The peak set is recomputed from the raw spectrum at each iteration so
    that subbands remain aligned with the evolving f1 estimate.

    Parameters
    ----------
    f1_init    : float   -- initial f1 estimate (Hz)
    freqs      : ndarray -- full frequency axis from compute_spectrum
    magnitudes : ndarray -- full magnitude spectrum from compute_spectrum
    B_hat      : float   -- B estimate (held fixed during this refinement)
    k_max      : int
    mu_init    : float   -- initial step size (paper: 0.005)
    max_iter   : int     -- max iterations (paper: 100)
    mu_stop    : float   -- convergence threshold (paper: 1e-5)

    Returns
    -------
    f1 : float -- refined first partial frequency (Hz)
    """
    f1 = f1_init
    mu = mu_init
    prev_sign = None

    for _ in range(max_iter):
        if abs(mu) < mu_stop:
            break

        pf, pm = select_prominent_peaks(freqs, magnitudes, f1, k_max)
        D = compute_deviations(B_hat, f1, pf, pm, k_max)
        valid = D[~np.isnan(D)]
        if len(valid) < 2:
            break

        half = max(len(valid) // 2, 1)
        avg_first_half = np.mean(valid[:half])

        # Positive avg_first_half = f1 too HIGH; negative = f1 too LOW
        cur_sign = -1 if avg_first_half > 0 else 1

        if prev_sign is not None and cur_sign != prev_sign:
            mu /= 2.0

        f1 = f1 * (1.0 + cur_sign * abs(mu))
        prev_sign = cur_sign

    return f1


# ---------------------------------------------------------------------------
# Full pipeline
# ---------------------------------------------------------------------------

from .settings import MeasurementSettings

_M = MeasurementSettings()   # defaults of the PFD "converged" rule live in settings.py
B_INIT = 1e-4                # estimate_B start value
STUCK_REL_TOL = 1e-4         # B within this RELATIVE distance of B_INIT counts as "never moved" (was written 1e-6*1e-4*100 = the same 1e-8)


def estimate_inharmonicity(signal, fs,
                           f_min=None, f_max=None,
                           k_max=50, n_fft=2**16,
                           refine=True, f1_hint=None,
                           min_partials=_M.pfd_min_partials, max_residual_cents=_M.pfd_max_residual_cents):
    """
    Full PFD inharmonicity estimation pipeline.

    Parameters
    ----------
    signal : ndarray — mono audio signal (float)
    fs     : int     — sample rate (Hz)
    f_min  : float   — lower bound for f1 search; default 20 Hz
    f_max  : float   — upper bound for f1 search; default 4000 Hz
    k_max  : int     — number of partials to use (paper: 50)
    n_fft  : int     — FFT size (paper: 2^16)
    refine : bool    — run f1 refinement before final B estimation
    min_partials, max_residual_cents : the "converged" rule (settings measurement.pfd_min_partials / pfd_max_residual_cents)

    Returns
    -------
    B  : float   — inharmonicity coefficient
    f1 : float   — (refined) first partial frequency (Hz)
    D  : ndarray — final deviation curve D_k for k = 1 … k_max
    """
    if f_min is None:
        f_min = 20.0
    if f_max is None:
        f_max = 4000.0

    freqs, magnitudes = compute_spectrum(signal, fs, n_fft=n_fft)
    # f1_hint: a measured first partial (engine.pitch).  Without it f1 is the STRONGEST peak in [f_min, f_max],
    # which is not the first partial when that is weak (bass); then B is computed for the wrong partial numbers.
    f1 = f1_hint if f1_hint else estimate_f1(freqs, magnitudes, f_min, f_max)
    peak_freqs, peak_mags = select_prominent_peaks(freqs, magnitudes, f1, k_max)
    B, converged = estimate_B(f1, peak_freqs, peak_mags, k_max=k_max)

    if refine:
        f1 = refine_f1(f1, freqs, magnitudes, B, k_max=k_max)
        peak_freqs, peak_mags = select_prominent_peaks(freqs, magnitudes, f1, k_max)
        B, converged = estimate_B(f1, peak_freqs, peak_mags, k_max=k_max)

    D = compute_deviations(B, f1, peak_freqs, peak_mags, k_max)
    # honest convergence: the iteration stopped by itself AND enough partials were matched with small residual
    n_valid = int(np.sum(~np.isnan(D)))
    info = dict(getattr(estimate_B, "last_info", {}))
    f0 = f1 / np.sqrt(1.0 + B)
    ks = np.arange(1, k_max + 1)
    mdl = ks * f0 * np.sqrt(1.0 + B * ks ** 2)
    with np.errstate(all="ignore"):
        dev_c = 1200.0 * np.log2((mdl - D) / mdl)   # D = model - observed
    dev_c = dev_c[~np.isnan(dev_c)]
    rms_c = float(np.sqrt(np.mean(dev_c ** 2))) if len(dev_c) else float("inf")
    info.update(n_partials=n_valid, residual_rms_cents=rms_c)
    estimate_inharmonicity.last_info = info
    stuck = abs(B - B_INIT) <= STUCK_REL_TOL * B_INIT   # the iteration never left its starting value
    info["stuck_at_start"] = bool(stuck)
    ok = bool(converged and n_valid >= min_partials and rms_c <= max_residual_cents and B > 1e-9 and not stuck)
    return B, f1, D, ok
