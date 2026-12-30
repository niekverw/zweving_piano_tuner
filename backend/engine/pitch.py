"""Pitch measurement: model fundamental f0 and inharmonicity B from interpolated spectral partials.

DEFINITION (used everywhere in this code base)
----------------------------------------------
    f_n = n * f0 * sqrt(1 + B * n^2)            (Fletcher 1964; Rauhala 2007 Eq. 1; Hinrichsen 2012 Eq. 3)

`f0` is the MODEL FUNDAMENTAL: the frequency the partial series extrapolates to for n -> 0 (the "ideal string"
frequency).  The FIRST PARTIAL is f_1 = f0 * sqrt(1+B), sharper than f0 by 600*log2(1+B) cents (0.9 c at
B=1e-3, 8.7 c at B=1e-2).  Stored `f0_hz`, `cents_deviation = 1200*log2(f0/f0_ET)`, and the values returned by
every tuning method (`TuningResult.deviations`) are deviations of f0.  `f1_hz` is reported separately.

TREBLE (MIDI >= treble_midi, PIT-06, PIT-08): with fewer than 4 partials B is weighted towards a prior, so the model
value f0*sqrt(1+B) is not the frequency that was read.  Therefore `f1_hz` is the MEASURED partial 1 whenever it was
found.  f0 is still the fitted model fundamental, so f1 = f0*sqrt(1+B) holds there only as closely as the fit does.

MARGIN OF f0 (PIT-09, PIT-10): +-k*f0_sigma_cents (k = b_prior_band_sigmas = 2).  Each fit has an interval for f0:
+-k times its least-squares standard error and, in the treble where B came from the prior-weighted fit, the central part
of the posterior over B as well.  The margin of a note combines how far the median interval of the counting windows
reaches from f0 with how far the farthest window's f0 lies from it.  With fewer than min_windows counting windows it
is unknown (None).  `f0_estimated` says that f0 rests on an assumed B, in the whole segment or in most windows.

METHOD (replaces "pYIN on a 10-cent grid anchored at 0.8*f_ET", which had a systematic +3.7 c bias, a 10-cent
quantisation and no output for bass notes)
-----------------------------------------------------------------------------------------------------------
1. Blackman-Harris spectrum of the analysis segment, zero padded >= 4x; peaks located by parabolic
   interpolation on the log magnitude (bias << 0.01 bin for this window).
2. Coarse stage: for f0 on a 2-cent grid within [-150, +80] cents of ET and a log grid of B, score the fraction of
   (log-compressed) peak weight lying within 12 cents of a model partial.  Only partials n <= sqrt(0.08/B) are used
   here so that the coarse B grid cannot move them by more than ~10 cents.  Works when partial 1 is weak or absent
   (bass), because it needs only some of the partials.
3. Refinement: partials n = 1, 2, ... (when that loses most of the coarse series: that whole series at once, PIT-15)
   are assigned to the nearest unique peak inside a shrinking tolerance and
   (f_n/n)^2 = f0^2 + f0^2*B*n^2 is solved by weighted, outlier-trimmed least squares (weights n^4/f_n^2 =
   inverse variance for equal Hz noise per partial).  f0 = sqrt(intercept), B = slope/intercept.
   If the slope is not positive B is reported as None ("below resolution"), and f0 is refit with B = 0.
4. Result carries the number of partials, residual, standard error of f0 in cents and a coverage figure
   (share of the 12 partial numbers from the lowest found one, below 5 kHz, that were found) for quality checks.

If no consistent set of >= 2 partials is found the pitch is NOT MEASURED (f0 = None); the expected ET pitch is
never substituted.
"""
from __future__ import annotations

import math
from dataclasses import dataclass, field, replace

import numpy as np
from scipy.ndimage import median_filter
from scipy.signal import find_peaks
from scipy.signal.windows import blackmanharris

from .settings import MeasurementSettings, b_prior as _b_prior_of_key

# the numbers live in engine/settings.py (MeasurementSettings); these names are the defaults, for readers and tests
_M = MeasurementSettings()
COARSE_TOL_CENTS = _M.coarse_tol_cents
MIN_PROMINENCE_DB = _M.min_prominence_db

# Treble (MIDI >= treble_midi): few partials, B cannot be determined from 1-3 of them, and a free-B fit then
# explains stray peaks with an absurd B (1.3e-2 at MIDI 90) while the dominant partial 1 stays unmatched.
# B is therefore bounded by register, and with < treble_min_partials_for_b partials it is ASSUMED (not measured).
# Prior: Young (1952), six pianos: inharmonicity 1.2 cents for mode 2 of middle C, doubled every EIGHT semitones above.
# Their formula gives the cents of mode n as 865.6 B n^2  ->  B(60) = 1.2 / (865.6*4) = 3.47e-4, B(m) = B(60)*2^((m-60)/8).
# (the numbers, with their sources, are MeasurementSettings.treble_midi, b_prior_*, b_range_factor, partial_scatter_cents, ...)


def b_prior(f0_et: float, cfg: MeasurementSettings = _M) -> float:
    """Assumed B for a note of expected fundamental f0_et: the trend of settings.b_prior at that pitch."""
    return float(_b_prior_of_key(69.0 + 12.0 * np.log2(f0_et / 440.0), cfg))


@dataclass
class PitchFit:
    f0_hz: float | None = None            # model fundamental
    f1_hz: float | None = None            # first partial: treble = the measured peak, else f0*sqrt(1+B) (None if B unknown)
    f1_model_hz: float | None = None      # f0*sqrt(1+B) with the B of the fit, measured or assumed: PFD's start value, not a reading
    B: float | None = None
    cents_deviation: float | None = None  # 1200*log2(f0/f_ET)
    f0_sigma_cents: float | None = None   # margin of the note over b_prior_band_sigmas (PIT-10); None: too few windows
    n_partials: int = 0
    partial_numbers: list[int] = field(default_factory=list)
    partials_hz: list[float] = field(default_factory=list)       # measured (interpolated) frequencies
    partials_prominence_db: list[float] = field(default_factory=list)
    residual_rms_cents: float | None = None
    coverage: float = 0.0                 # found / expected among model partials n<=12 below 5 kHz
    explained_weight: float = 0.0         # share of (compressed) peak weight explained by the model
    status: str = "not_measured"          # "ok" | "not_measured"
    reason: str = ""
    B_assumed: float | None = None        # treble with too few partials: B was NOT measured, this prior value was used
    n_windows: int = 0                    # 1-s windows that gave a fit (f0 and B are medians over them when >= 3)
    f0_window_spread_cents: float | None = None   # 1.4826*MAD of the per-window f0 (cents); None without windows
    f0_low_hz: float | None = None        # interval of f0 from this fit's own data (treble: and the B prior), not
    f0_high_hz: float | None = None       # replaced by the windows; f0_sigma_cents is what to show for the note
    f0_estimated: bool = False            # f0 rests on an assumed B (whole segment, or most windows)


def _spectrum(segment: np.ndarray, sr: int):
    x = np.asarray(segment, float)
    x = x - x.mean()
    n = 1 << int(np.ceil(np.log2(max(len(x), 1024) * 4)))
    sp = np.abs(np.fft.rfft(x * blackmanharris(len(x)), n))
    return np.fft.rfftfreq(n, 1.0 / sr), sp


def find_spectral_peaks(freqs: np.ndarray, mag: np.ndarray, f_lo: float, f_hi: float, floor_halfwidth_hz: float,
                        min_prominence_db: float = MIN_PROMINENCE_DB, natural_res_hz: float = 0.0):
    """Interpolated peaks in [f_lo, f_hi].  Prominence = peak level minus the median level within
    +-floor_halfwidth_hz (dB).  Returns (freq_hz, prominence_db) arrays."""
    df = freqs[1] - freqs[0]
    lo, hi = max(2, int(f_lo / df)), min(len(mag) - 2, int(f_hi / df))
    if hi <= lo:
        return np.array([]), np.array([])
    db = 20 * np.log10(mag + 1e-20)
    pk, _ = find_peaks(mag[lo:hi], distance=max(1, int(0.5 * 4 / 1)))   # ~ half a main-lobe-pad apart
    pk = pk + lo
    w = max(3, int(floor_halfwidth_hz / df))
    # vectorised: parabola test for all peaks at once, then one median per peak over its window (identical values
    # to the former per-peak loop; windows clipped at the spectrum start are handled one by one).  A running median
    # (same element, the window has an odd length): the treble windows are thousands of bins wide, and taking each
    # median on its own was more than half of the time of a measurement.
    a_, b_, c_ = db[pk - 1], db[pk], db[pk + 1]
    den = a_ - 2 * b_ + c_
    ok = den < 0
    pk, a_, b_, c_, den = pk[ok], a_[ok], b_[ok], c_[ok], den[ok]
    dd = 0.5 * (a_ - c_) / den
    floor = np.empty(len(pk))
    interior = (pk - w >= 0) & (pk + w + 1 <= len(db))
    if interior.any():
        at = pk[interior]                                   # ascending
        lo_w = at[0] - w
        floor[interior] = median_filter(db[lo_w: at[-1] + w + 1], size=2 * w + 1)[at - lo_w]
    for i in np.where(~interior)[0]:
        floor[i] = np.median(db[max(0, pk[i] - w): pk[i] + w + 1])
    prom_all = b_ - floor
    sel = prom_all >= min_prominence_db
    out_f = list(freqs[pk[sel]] + dd[sel] * df)
    out_p = list(prom_all[sel])
    out_f, out_p = np.array(out_f), np.array(out_p)
    if natural_res_hz > 0 and len(out_f) > 1:
        # spectral skirts: a peak within (8 + dB_difference/3) natural bins of a peak that is >15 dB stronger is leakage, not a partial
        lvl = out_p  # prominence is level above a common-ish floor; difference of prominences ~ level difference
        keep = np.ones(len(out_f), bool)
        for i in range(len(out_f)):
            diff = lvl - lvl[i]
            near = np.abs(out_f - out_f[i]) < (8 + np.maximum(diff, 0) / 3.0) * natural_res_hz
            if np.any(near & (diff > 15.0)):
                keep[i] = False
        out_f, out_p = out_f[keep], out_p[keep]
    return out_f, out_p


def _expected_partials(f0: float, B: float, n_max: int, f_max: float = 8000.0):
    n = np.arange(1, n_max + 1, dtype=float)
    f = n * f0 * np.sqrt(1.0 + B * n * n)
    k = f < f_max
    return n[k], f[k]


def _coarse_partials(B: float) -> int:
    """How many partials the coarse search looks at for a given B."""
    return int(np.clip(np.floor(np.sqrt(0.08 / B)), 2, 10))


def _coarse_search(pf, w, f0_et, cents_range, b_range=None, tol_cents=COARSE_TOL_CENTS, b_max=math.inf):
    """Grid search (f0 offset x B).  Only peaks below the highest model partial used (+2%) enter the score, so
    the score is the share of the weight of the peaks it can explain."""
    order = np.argsort(pf)
    pf, w = pf[order], w[order]
    Bs = np.geomspace(2e-5, 4e-2, 22)
    Bs = Bs[Bs <= b_max]
    if b_range is not None:
        Bs = np.geomspace(b_range[0], b_range[1], 5)
    best = (-1.0, None, None)
    for step, lo_hi in ((4.0, cents_range), (1.0, None)):
        if lo_hi is None:
            c0 = 1200 * np.log2(best[1] / f0_et)
            cs = np.arange(c0 - 4, c0 + 4.1, 1.0)
            Bgrid = Bs[np.argsort(np.abs(np.log(Bs / best[2])))[:3]]
        else:
            cs = np.arange(lo_hi[0], lo_hi[1] + 0.1, step)
            Bgrid = Bs
        for B in Bgrid:
            nmax = _coarse_partials(B)
            n = np.arange(1, nmax + 1, dtype=float)
            shape = n * np.sqrt(1 + B * n * n)
            model = f0_et * 2 ** (cs[:, None] / 1200.0) * shape[None, :]            # (nc, nmax)
            d = np.abs(1200 * np.log2(pf[:, None, None] / model[None, :, :]))        # (npk, nc, nmax)
            hit = (d < tol_cents).any(axis=2)                                  # (npk, nc)
            limit = model[:, -1] * 1.02
            inrange = pf[:, None] <= limit[None, :]
            num = (w[:, None] * (hit & inrange)).sum(0)
            den = (w[:, None] * inrange).sum(0) + 1e-9
            matched = (d.min(axis=0) < tol_cents).sum(axis=1)
            score = num / den - 0.15 * (1 - matched / nmax)
            k = int(np.argmax(score))
            if score[k] > best[0]:
                best = (float(score[k]), float(f0_et * 2 ** (cs[k] / 1200.0)), float(B))
    return best


def _lsq(n, f, B_free=True, b_max=math.inf):
    """Weighted LS of (f/n)^2 = a + b n^2.  Returns f0, B (or None), cov info; None when B comes out above `b_max`
    (PIT-12: such a series is not one string's).

    Error model behind the weights: y = (f_n/n)^2 = f0^2 (1 + B n^2) is linear in n^2.  A frequency error s_f of
    partial n gives s_y = 2 f s_f / n^2, so the weight is 1/s_y^2 ~ n^4 / (f^2 s_f^2); the n^4 only converts a
    frequency error into an error of y.  The former choice s_f = const (Hz) gave w = n^4/f^2, i.e. the high partials
    dominated.  Measured partial frequencies of real pianos scatter by a few cents about the model independent of n
    (CP70: 2-3.5 cents rms; unison beating, string non-idealities), so s_f = f * s_c and w = n^4/f^4."""
    y = (f / n) ** 2
    w = n ** 4 / f ** 4
    if B_free and len(n) >= 2:
        X = np.stack([np.ones_like(n), n * n], 1)
        W = np.diag(w)
        A = X.T @ W @ X
        try:
            beta = np.linalg.solve(A, X.T @ W @ y)
            cov = np.linalg.inv(A)
        except np.linalg.LinAlgError:
            return None
        a, b = beta
        if a > 0 and b > b_max * a:
            return None
        if a > 0 and b > 0:
            return dict(f0=float(np.sqrt(a)), B=float(b / a), a=a, b=b, cov=cov, w=w, y=y)
    # B not positive / not estimable -> B = 0
    a = float(np.sum(w * y) / np.sum(w))
    if a <= 0:
        return None
    cov = np.array([[1.0 / np.sum(w), 0], [0, np.inf]])
    return dict(f0=float(np.sqrt(a)), B=None, a=a, b=0.0, cov=cov, w=w, y=y)


MIDDLE_C_HZ = 440.0 * 2.0 ** (-9 / 12)
CENTS_PER_REL = 1200.0 / np.log(2.0) * 0.5     # d(cents) per relative change of y = (f/n)^2


def _f0sq_given_b(n, f, B):
    """f0^2 that fits the partials (n, f) best when B is given (weights n^4/f^4, as in `_lsq`).  B: scalar or array."""
    y = (f / n) ** 2
    g = 1.0 + np.asarray(B, float)[..., None] * n ** 2
    return (g / y).sum(-1) / ((g / y) ** 2).sum(-1)


def _central_interval(values, weights, sigmas: float) -> tuple[float, float]:
    """(below, above), both >= 0: how far from 0 the central part of a weighted sample reaches that holds as much as
    +-`sigmas` holds of a normal distribution.  Quantiles, because the posterior of f0 over B is skewed."""
    order = np.argsort(values)
    middle = np.cumsum(weights[order]) - weights[order] / 2.0
    tail = 0.5 * math.erfc(sigmas / math.sqrt(2.0))
    lo, hi = np.interp([tail, 1.0 - tail], middle, values[order])
    return float(max(-lo, 0.0)), float(max(hi, 0.0))


def f0_margin_cents(sigma: float | None, cfg: MeasurementSettings = _M) -> float | None:
    """The +- to show around an f0 (PIT-09): b_prior_band_sigmas = 2 sigma, about 95%.  None when sigma could not be
    determined; never 0."""
    if sigma is None or not (math.isfinite(sigma) and sigma > 0):
        return None
    return float(cfg.b_prior_band_sigmas * sigma)


def _set_margin(fit: PitchFit, wf: list[PitchFit], cfg: MeasurementSettings) -> None:
    """The one place that makes f0_sigma_cents (PIT-09, PIT-10), from the counting windows of the note: the margin
    combines the reach from f0 to the farther end of their median interval with the reach to the farthest window's f0;
    sigma is the margin over k.  The full range, because the median deviation is 0 when most windows agree."""
    cents = lambda hi, lo: 1200 * np.log2(hi / lo)
    interval = max(cents(fit.f0_hz, np.median([w.f0_low_hz for w in wf])),
                   cents(np.median([w.f0_high_hz for w in wf]), fit.f0_hz), 0.0)
    windows = max(abs(cents(w.f0_hz, fit.f0_hz)) for w in wf)
    fit.f0_sigma_cents = float(np.hypot(interval, windows) / cfg.b_prior_band_sigmas) or None


def _treble_fit(n, f, Bp, Blo, Bhi, cfg: MeasurementSettings = _M):
    """f0 and B of a treble note by MAP: minimise  sum_i (r_i / SIGMA_C)^2 + (ln(B/Bp) / sigma_B)^2  over B, with
    a = f0^2 in closed form for each B (used when there are < 4 partials or the free fit leaves the band); r_i = residual of partial i in cents, Bp = Young prior, sigma_B =
    ln(b_range_factor)/2 (the plausible band prior/3 .. prior*3 is +-2 sigma).  Weight of the prior: it counts like
    one extra observation of the prior value with the scatter of its band, so one or two partials can move B only
    a little, and four or more partials with a clear B override it.  With one partial B is the prior.  The interval
    of the posterior of f0 over B is returned as `reach` (cents below and above f0) and enters the fit's interval.  `B` is reported as
    measured only with >= treble_min_partials_for_b partials (`assumed` otherwise)."""
    if len(n) >= cfg.treble_min_partials_for_b:
        # B is determinable: free fit, kept when inside the plausible band (otherwise the MAP below pulls it in)
        sol = _lsq(n, f)
        if sol is not None and sol["B"] is not None and Blo <= sol["B"] <= Bhi:
            sol.update(assumed=False, n_par=2, reach=(0.0, 0.0))
            return sol
    sB = np.log(cfg.b_range_factor) / cfg.b_prior_band_sigmas
    y = (f / n) ** 2
    lnB = np.log(Bp) + np.linspace(-3.5, 3.5, 141)
    Bg = np.exp(lnB)
    g = 1.0 + Bg[:, None] * n[None, :] ** 2
    a = _f0sq_given_b(n, f, Bg)
    r = CENTS_PER_REL * (y[None, :] - a[:, None] * g) / y[None, :]
    J = (r ** 2).sum(1) / cfg.partial_scatter_cents ** 2 + ((lnB - np.log(Bp)) / sB) ** 2
    k = int(np.argmin(J))
    pw = np.exp(-(J - J[k]) / 2.0)
    pw /= pw.sum()
    c = 1200 * np.log2(np.sqrt(a) / np.sqrt(a[k]))
    reach = _central_interval(c, pw, cfg.b_prior_band_sigmas)
    w = 1.0 / y ** 2
    den = float(np.sum(w * g[k] ** 2))
    return dict(f0=float(np.sqrt(a[k])), B=float(Bg[k]), a=float(a[k]), b=float(a[k] * Bg[k]),
                cov=np.array([[1.0 / den, 0], [0, np.inf]]), w=w, y=y, assumed=len(n) < cfg.treble_min_partials_for_b,
                n_par=1, reach=reach)


def _partial_1(numbers, hz) -> float | None:
    """The measured first partial, or None when it was not among the partials."""
    return next((float(f) for n, f in zip(numbers, hz) if int(n) == 1), None)


def _treble_from_hz(cfg: MeasurementSettings) -> float:
    """Lowest expected pitch that gets the treble handling (PIT-06)."""
    return 440.0 * 2.0 ** ((cfg.treble_midi - 69) / 12.0) * 0.999


def measure_pitch(segment: np.ndarray, sr: int, f0_et: float,
                  search_cents: tuple[float, float] | None = None, windows: bool = True,
                  settings: MeasurementSettings | None = None, key_b: float | None = None) -> PitchFit:
    """Measure the model fundamental f0 and B of one piano note around its expected ET pitch.

    Stored value (also what a live meter should show): the fit of the whole segment gives the partial assignment,
    the partials and the quality numbers; f0 and B themselves are the MEDIANS over overlapping 1-s windows (hop
    0.25 s) of the segment, each window fitted independently by the same procedure.  On real piano notes one
    2-s fit moved by a median of 2.5 cents (p90 26) when the window start moved by up to 0.75 s; the median of
    windows moves by 0.2 cents (p90 1.7) (docs/deviations.md PIT-05).  Below the treble only windows that explain
    enough partials count (PIT-07).  With fewer than 3 usable windows (or a segment shorter than 1.5 s) no median is
    taken: the best-supported single fit is returned, and the margin of its f0 is unknown (PIT-10).

    `key_b`: the B this piano has at this key, when that is known (the live meter, PIT-13): it takes the place of the
    Young prior of the treble."""
    cfg = settings or _M
    search_cents = cfg.pitch_search_cents if search_cents is None else search_cents
    fit = _measure_once(segment, sr, f0_et, search_cents, cfg, key_b)
    if not windows or fit.status != "ok":
        return fit
    win, hop = int(cfg.window_s * sr), int(cfg.window_hop_s * sr)
    if len(segment) < win + 2 * hop:
        return fit
    wf = [_measure_once(segment[a:a + win], sr, f0_et, search_cents, cfg, key_b) for a in range(0, len(segment) - win + 1, hop)]
    wf = [w for w in wf if w.status == "ok"]
    if f0_et < _treble_from_hz(cfg):
        # PIT-07: two strings of one note at different pitches can make a window (or the whole segment) lock on to a
        # false series that takes some partials from each; such a fit explains far fewer partials than a true one.
        # Only fits with enough partials vote, and a poorly supported whole-segment fit is replaced by the best window.
        best = max([fit, *wf], key=lambda w: w.n_partials)
        need = cfg.window_min_support * best.n_partials
        wf = [w for w in wf if w.n_partials >= need]
        if fit.n_partials < need:
            fit = replace(best)
    fit.n_windows = len(wf)
    if len(wf) >= cfg.min_windows:
        _combine_windows(fit, wf, f0_et, cfg)
        # PIT-12: a median between two groups of windows is a pitch that no part of the recording has
        if min(abs(1200 * np.log2(w.f0_hz / fit.f0_hz)) for w in wf) > cfg.window_max_gap_cents:
            return PitchFit(reason="the parts of the recording give different pitches: more than one note sounds")
    return fit


def octave_heard(samples: np.ndarray, sr: int, f0_et: float, fit: PitchFit, cfg: MeasurementSettings = _M) -> str | None:
    """The note an octave from the one measured that sounds instead of it (PIT-14, PIT-16), or None.  "above": the odd
    partials of the measured note are missing.  "below": strong peaks halfway between its partials, the odd partials of the
    lower note.  The live meter has the same rule (frontend/src/audio/enginePitch/liveFit.ts)."""
    if fit.f0_hz is None:
        return None
    freqs, mag = _spectrum(samples, sr)
    # from below the note an octave down, with a floor narrow enough to tell its peaks from the ones halfway
    hz, _ = find_spectral_peaks(freqs, mag, max(0.3 * f0_et, 20.0), min(cfg.pitch_f_max_hz, 0.45 * sr), max(f0_et * 0.25, 15.0),
                                min_prominence_db=cfg.min_prominence_db, natural_res_hz=sr / len(samples))
    if len(hz) == 0:
        return None
    level = 20 * np.log10(mag[np.round(hz / freqs[1]).astype(int)] + 1e-20)
    level -= level.max()
    B = fit.B or fit.B_assumed or 0.0

    def numbers(f0, b, highest):
        """The partial of (f0, b) that each peak is; 0 for none."""
        r = (hz / f0) ** 2                                    # = n^2 (1 + b n^2)
        n = np.maximum(1, np.round(np.sqrt((np.sqrt(1 + 4 * b * r) - 1) / (2 * b) if b > 0 else r)))
        near = np.abs(1200 * np.log2(hz / (n * f0 * np.sqrt(1 + b * n * n)))) < cfg.octave_tol_cents
        return np.where(near & (n <= highest), n, 0).astype(int)

    own = numbers(fit.f0_hz, B, cfg.octave_max_partial)
    # the lower note: half the pitch and, in these terms, a quarter of the B
    low = numbers(fit.f0_hz / 2, B / 4, cfg.octave_below_max_partial)
    halfway = (own == 0) & (low % 2 == 1)
    strongest = sorted((level[halfway & (low == n)].max() for n in set(low[halfway])), reverse=True)
    if strongest and strongest[0] > cfg.octave_below_half_db and (
            strongest[0] == 0.0 or (len(strongest) > 1 and strongest[1] > cfg.octave_below_second_db)):
        return "below"
    odd, even = level[own % 2 == 1], level[(own > 0) & (own % 2 == 0)]
    if len(even) and (len(odd) == 0 or odd.max() - even.max() < cfg.octave_above_odd_db):
        return "above"
    return None


def _set_pitch(fit: PitchFit, f0: float, B: float | None, f0_et: float, f1_measured: float | None = None) -> None:
    """The one place that derives the reported frequencies from a model (f0, B): f0, first partial and cents.
    `f1_measured` (treble only) is reported as the first partial instead of the model value."""
    fit.f0_hz = float(f0)
    fit.f1_model_hz = None if B is None else float(f0 * np.sqrt(1 + B))
    fit.f1_hz = fit.f1_model_hz if f1_measured is None else float(f1_measured)
    fit.cents_deviation = float(1200 * np.log2(f0 / f0_et))


def _note_b(fit: PitchFit, wf: list[PitchFit], cfg: MeasurementSettings) -> float | None:
    """The B of the note: the median over the windows that have one; for a measured B only when enough windows
    measured it, else that of the whole segment."""
    if fit.B_assumed is not None:
        return float(np.median([w.B or w.B_assumed for w in wf if (w.B or w.B_assumed)]))
    bs = [w.B for w in wf if w.B]
    return float(np.median(bs)) if len(bs) >= cfg.min_windows else fit.B


def _combine_windows(fit: PitchFit, wf: list[PitchFit], f0_et: float, cfg: MeasurementSettings) -> None:
    """Replace f0, f1 and B of the whole-segment fit by those over the windows (PIT-05)."""
    f0s = np.array([w.f0_hz for w in wf])
    f0 = float(np.median(f0s))
    c = 1200 * np.log2(f0s / f0)
    fit.f0_window_spread_cents = float(1.4826 * np.median(np.abs(c - np.median(c))))
    B = _note_b(fit, wf, cfg)
    fit.f0_estimated = fit.B_assumed is not None or 2 * sum(w.B_assumed is not None for w in wf) > len(wf)
    if fit.B_assumed is not None:
        fit.B_assumed, fit.B = B, None
    else:
        fit.B = B
    f1 = None
    if f0_et >= _treble_from_hz(cfg):
        f1s = [p for p in (_partial_1(w.partial_numbers, w.partials_hz) for w in wf) if p is not None]
        f1 = float(np.median(f1s)) if f1s else None
    _set_pitch(fit, f0, B, f0_et, f1)
    _set_margin(fit, wf, cfg)


def _measure_once(segment: np.ndarray, sr: int, f0_et: float, search_cents: tuple[float, float],
                  cfg: MeasurementSettings = _M, key_b: float | None = None) -> PitchFit:
    fit = PitchFit()
    treble = f0_et >= _treble_from_hz(cfg)
    Bp = key_b or b_prior(f0_et, cfg)
    Blo, Bhi = Bp / cfg.b_range_factor, Bp * cfg.b_range_factor
    # PIT-12: no string has a larger B; wound strings run above the trend below middle C, so its value is the least used
    b_max = cfg.b_max_prior_factor * b_prior(max(f0_et, MIDDLE_C_HZ), cfg)
    if len(segment) < sr // 4 or not np.any(segment):
        fit.reason = "segment too short or silent"
        return fit
    freqs, mag = _spectrum(segment, sr)
    f_hi = min(cfg.pitch_f_max_hz, 0.45 * sr)
    pf, prom = find_spectral_peaks(freqs, mag, 0.6 * f0_et, f_hi, floor_halfwidth_hz=max(f0_et * 0.5, 15.0),
                                   min_prominence_db=cfg.min_prominence_db, natural_res_hz=sr / len(segment))
    if len(pf) < (1 if treble else 2):
        fit.reason = f"only {len(pf)} spectral peaks above the local floor"
        return fit
    wgt = np.clip((prom - 10.0) / 30.0, 0.0, 1.0)
    score, f0c, Bc = _coarse_search(pf, wgt, f0_et, search_cents, (Blo, Bhi) if treble else None, cfg.coarse_tol_cents,
                                  math.inf if treble else b_max)
    if treble:
        # a treble note often has ONE clear partial (partial 1) and little else above the floor: when one peak is far
        # stronger than everything else, lies where partial 1 of this key can be, and the coarse result does not
        # explain it (or there is no coarse result), the series starts from that peak (B assumed)
        top = int(np.argmax(prom))
        f_lo = f0_et * 2 ** (search_cents[0] / 1200.0) * np.sqrt(1 + Bp)
        f_hi1 = f0_et * 2 ** (search_cents[1] / 1200.0) * np.sqrt(1 + Bp)
        # competitors: peaks that are neither the same partial (unison strings, skirts: within 40 cents) nor its own
        # partials 2-4 (within 30 cents of the B-assumed prediction)
        nn = np.arange(2, 5)
        pred = pf[top] * nn * np.sqrt((1 + Bp * nn ** 2) / (1 + Bp))
        near = np.abs(1200 * np.log2(pf / pf[top])) < 40.0
        near |= (np.abs(1200 * np.log2(pf[:, None] / pred[None, :])) < 30.0).any(axis=1)
        rest = prom[~near]
        sole = (prom[top] >= cfg.sole_partial_prominence_db and f_lo <= pf[top] <= f_hi1 and
                (len(rest) == 0 or prom[top] - rest.max() >= cfg.sole_partial_margin_db))
        if sole:
            explained = False
            if f0c is not None and score >= cfg.min_coarse_score:
                nm = np.arange(1, 13)
                mod = nm * f0c * np.sqrt(1 + Bc * nm ** 2)
                explained = bool(np.any(np.abs(1200 * np.log2(pf[top] / mod)) < 15.0))
            if not explained:
                score, f0c, Bc = 1.0, float(pf[top] / np.sqrt(1 + Bp)), Bp
    if f0c is None or score < cfg.min_coarse_score:
        fit.reason = f"no consistent partial series (best score {score:.2f})"
        return fit

    # --- refinement (MAT-like): extend the partial set one n at a time, refitting each time ---
    def assign(f0_, B_, n, tol, min_prom=0.0):
        fm = n * f0_ * np.sqrt(1 + (B_ or 0.0) * n * n)
        d = 1200 * np.log2(pf / fm)
        # a partial must also be about as strong as the ones already found (within 45 dB of their median):
        # otherwise a noise-floor peak 10-20 dB over the floor that happens to lie near the prediction of a
        # missing partial (hammer node, decayed) is taken as that partial and bends f0 and B
        cand = np.where((np.abs(d) <= tol) & (prom >= min_prom))[0]
        if len(cand) == 0:
            return None
        return int(cand[np.argmax(prom[cand])])

    fewest = 1 if treble else 2

    def series_fit(ns, fs):
        n_, f_ = np.array(ns), np.array(fs)
        return _treble_fit(n_, f_, Bp, Blo, Bhi, cfg) if treble else _lsq(n_, f_, b_max=b_max)

    def refine(seed=()):
        """(partial numbers, frequencies, prominences, fit), or None with fewer than 2 (treble: 1) partials.  `seed`:
        (partial number, peak) pairs to start from together, instead of from partial 1 upward (PIT-15)."""
        f0, B, sol = f0c, Bc, None
        ns, fs, ps = [], [], []
        n, misses = 1, 0
        if seed:
            ns, fs, ps = [float(k) for k, _ in seed], [pf[j] for _, j in seed], [prom[j] for _, j in seed]
            sol = series_fit(ns, fs)
            if sol is None:
                return None
            f0, B, n = sol["f0"], sol["B"], _coarse_partials(Bc) + 1
        while n <= 80 and misses < cfg.assign_max_misses:
            if n * f0 * np.sqrt(1 + (B or 0.0) * n * n) > f_hi:
                break
            j = assign(f0, B, n, cfg.assign_tol_first_cents if len(ns) < 3 else cfg.assign_tol_cents,
                       (np.median(ps) - cfg.assign_prominence_below_median_db) if len(ps) >= 2 else 0.0)
            if j is None:
                misses += 1
            else:
                ns.append(float(n)), fs.append(pf[j]), ps.append(prom[j])
                if len(ns) >= fewest:
                    sol_ = series_fit(ns, fs)
                    if sol_ is None:        # not a partial of this string: with it no possible B fits (PIT-12)
                        ns.pop(), fs.pop(), ps.pop()
                        misses += 1
                    else:
                        f0, B, sol, misses = sol_["f0"], sol_["B"], sol_, 0
                else:
                    f0, misses = fs[0] / (n * np.sqrt(1 + (B or 0.0) * n * n)), 0
            n += 1
        if sol is None:
            return None
        # final pass: re-assign every n with the final model (tight tolerance) and trim outliers
        for _ in range(3):
            ns_, fs_, ps_ = [], [], []
            for n in range(1, 81):
                if n * f0 * np.sqrt(1 + (B or 0.0) * n * n) > f_hi:
                    break
                j = assign(f0, B, n, cfg.assign_tol_final_cents, np.median(ps) - cfg.assign_prominence_below_median_db)
                if j is not None:
                    ns_.append(float(n)), fs_.append(pf[j]), ps_.append(prom[j])
            sol_ = series_fit(ns_, fs_) if len(ns_) >= fewest else None
            if sol_ is None:
                break
            f0, B, sol = sol_["f0"], sol_["B"], sol_
            ns, fs, ps = ns_, fs_, ps_
        return ns, fs, ps, sol

    found = refine()
    if not treble:
        # PIT-15: when partial 1 is some cents off the series, B from partials 1-3 is false and the rest is not found.  A fit
        # that lost most of the coarse series is made again from that whole series, and gives way when it has far fewer
        # partials (the rule of PIT-07).
        seed = [(k, j) for k in range(1, _coarse_partials(Bc) + 1) if (j := assign(f0c, Bc, k, cfg.coarse_tol_cents)) is not None]
        kept = 0 if found is None else sum(k in found[0] for k, _ in seed)
        if len(seed) >= fewest and kept < cfg.window_min_support * len(seed):
            other = refine(seed)
            if other is not None and (found is None or len(found[0]) < cfg.window_min_support * len(other[0])):
                found = other
    if found is None:
        fit.reason = "fewer than 2 partials assigned"
        return fit
    ns, fs, ps, sol = found
    f0, B = sol["f0"], sol["B"]
    ns, fs, ps = np.array(ns), np.array(fs), np.array(ps)
    assumed = False
    if treble:
        sol = _treble_fit(ns, fs, Bp, Blo, Bhi, cfg)      # final model on the final partial set
        f0, B, assumed = sol["f0"], sol["B"], sol["assumed"]
    mdl = ns * f0 * np.sqrt(1 + (B or 0.0) * ns ** 2)
    res = 1200 * np.log2(fs / mdl)
    if treble:
        # requirement: a clearly dominant peak below the highest assigned partial must be matched by the model
        top = int(np.argmax(prom))
        matched = bool(np.any(np.abs(1200 * np.log2(pf[top] / fs)) < 15.0))
        if not matched and prom[top] - ps.max() >= cfg.unexplained_peak_db:
            fit.reason = f"dominant peak at {pf[top]:.1f} Hz is not explained by the fit"
            return fit

    f0 = sol["f0"]
    # standard error of f0 (cents): var(a) from the weighted fit, scaled by the residual variance
    n_par = sol["n_par"] if treble else (2 if B else 1)
    dof = max(len(ns) - n_par, 1)
    s2 = float(np.sum(sol["w"] * (sol["y"] - (sol["a"] + sol["b"] * ns ** 2)) ** 2) / dof) if len(ns) > n_par else None
    if s2 is not None:
        var_a = sol["cov"][0, 0] * s2
        sigma_c = float(1200 / np.log(2) * 0.5 * np.sqrt(max(var_a, 0)) / sol["a"])
    else:
        sigma_c = None
    f1 = _partial_1(ns, fs) if treble else None

    # coverage: of the 12 partial numbers starting at the lowest FOUND one (piano bass strings radiate their first
    # partials weakly, so the series legitimately starts at n=3..8), the share below 5 kHz that was found
    n0 = int(ns.min())
    n_all, f_all = _expected_partials(f0, B or 0.0, n0 + cfg.coverage_partials - 1, cfg.coverage_f_max_hz)
    n_exp = n_all[n_all >= n0]
    found = sum(1 for n in n_exp if n in set(ns.tolist()))
    # explained weight over ALL peaks (in the model's audible range)
    nn, ff = _expected_partials(f0, B or 0.0, 80, f_hi)
    dmin = np.abs(1200 * np.log2(pf[:, None] / ff[None, :])).min(axis=1)
    # energy-like weights (prominence capped at 50 dB) so that dozens of noise-floor peaks (14-20 dB) cannot outweigh
    # the few strong partials of a treble note
    ew = 10.0 ** (np.minimum(prom, 50.0) / 10.0)
    expl = float(ew[dmin < cfg.explained_tol_cents].sum() / ew.sum())

    fit.B = None if (B is None or assumed) else float(B)       # an assumed B is never reported as measured
    fit.B_assumed = float(B) if assumed else None
    fit.n_partials = int(len(ns))
    fit.partial_numbers = [int(n) for n in ns]
    fit.partials_hz = [float(x) for x in fs]
    fit.partials_prominence_db = [float(x) for x in ps]
    fit.residual_rms_cents = float(np.sqrt(np.mean(res ** 2)))
    fit.coverage = float(found / max(len(n_exp), 1))
    fit.explained_weight = expl
    _set_pitch(fit, f0, B, f0_et, f1)
    fit.f0_estimated = fit.B_assumed is not None
    reach = sol["reach"] if treble else (0.0, 0.0)
    below, above = (float(np.hypot(r, cfg.b_prior_band_sigmas * (sigma_c or 0.0))) for r in reach)
    fit.f0_low_hz, fit.f0_high_hz = float(f0 * 2 ** (-below / 1200)), float(f0 * 2 ** (above / 1200))
    fit.status = "ok"
    return fit
