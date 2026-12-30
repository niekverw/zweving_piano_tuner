"""CRI (Connected Reference Interval) tuning with MAT (Median-Adjustive Trajectories) measurement, as published.

Sources, read in full (docs/deviations.md CRI-05 lists what they leave open and what we chose):
  [M] Hodgkinson, Wang, Timoney, Lazzarini, "Handling inharmonic series with median-adjustive trajectories", DAFx-09, 2009
  [P] Tuovinen, Hu, Valimaki, "Toward automatic tuning of the piano", SMC 2019
  [T] Tuovinen, "Signal processing in a semi-automatic piano tuning system", MSc thesis, Aalto University, 2019

The keys are tuned one after another, as a tuner does.  Each key is compared with keys that are already tuned; every such
interval says where the key should go, so that its first matching pair of partials beats as it does in equal temperament,
and the key goes to the geometric mean of those answers ([P] Eq. 13, [T] Eq. 34).  This is the version WITHOUT weights and with
the intervals the authors found best ([P] Sec. 5.5, [T] Table 9: 5.1 cents from a professional tuner, with weights 5.7).

One rule is ours: when the answers of a key's intervals lie too far apart, the key gets no value (CRI-05).
"""
from __future__ import annotations

import math

import numpy as np

from .settings import CriSettings, MeasurementSettings, TuningSettings, b_plausible
from .tuning_report import reason

A4 = 69
KEY1 = 20                                   # midi = key number + 20

# partial numbers of the first matching pair, (partial of the LOWER key, partial of the UPPER key), per distance in semitones.
# 4..12: [P] Table 2.  16, 19, 24, 28 (tenth, octave + fifth, double octave, double octave + third): the same rule.
RATIOS = {4: (5, 4), 5: (4, 3), 7: (3, 2), 9: (5, 3), 12: (2, 1), 16: (5, 2), 19: (3, 1), 24: (4, 1), 28: (5, 1)}

# the reference octave F3-F4 in order of tuning ("Defebaugh F-F"), key number -> reference keys: read from the crosses and
# circles of [T] Fig. 28; F4 (45) is missing there and read from [P] Fig. 7a, which shows the same order
TEMPERAMENT = ((37, (49,)), (33, (37,)), (42, (33, 37, 49)), (38, (33, 42)), (41, (37,)), (36, (41,)), (40, (33, 49)),
               (34, (38, 41)), (43, (34, 36, 38)), (39, (34, 43)), (35, (39, 40, 42)), (44, (35, 37, 39, 40, 49)),
               (45, (33, 36, 38, 40, 41, 49)))


def tuning_order() -> list[tuple[int, tuple[int, ...]]]:
    """[(midi, reference midis)] after A4, in order of tuning ([P] Sec. 5.5 and Fig. 7, [T] Sec. 6.2.2)."""
    order = [(k + KEY1, tuple(r + KEY1 for r in refs)) for k, refs in TEMPERAMENT]
    order += [(k + KEY1, (k + KEY1 - 12,)) for k in range(46, 89) if k != 49]              # F#4-C8: octaves
    for k in range(32, 0, -1):                                                             # E3-A0
        up = (7, 12, 16) if k >= 22 else (7, 12, 16, 19, 24, 28)                           # from F2 down three more intervals
        order.append((k + KEY1, tuple(k + KEY1 + i for i in up)))
    return order


def interval(n: int, ref: int) -> tuple[int, int, float]:
    """(k, l, c) of [P] Table 2 for tuning key n against key ref: partial k of n meets partial l of ref, and in equal
    temperament partial l lies c cents above partial k."""
    low, high = RATIOS[abs(ref - n)]
    k, l = (low, high) if ref > n else (high, low)
    return k, l, 1200.0 * math.log2(l / k) + 100.0 * (ref - n)


def target_f0(n: int, B_n: float, tuned: dict[int, tuple[float, float]], refs) -> float:
    """[P] Eq. 13-14: geometric mean over the reference keys.  tuned: {midi: (f0, B)}."""
    logs = []
    for r in refs:
        k, l, c = interval(n, r)
        f, B = tuned[r]
        logs.append(math.log2(l * f / k) + 0.5 * math.log2((1.0 + B * l * l) / (1.0 + B_n * k * k)) - c / 1200.0)
    return 2.0 ** (sum(logs) / len(logs))


# ------------------------------------------------------------------------------------------------------------ MAT
def b_from_two_partials(fm: float, m: int, fk: float, k: int) -> float:
    """[M] Eq. 8 = [P] Eq. 6."""
    r = (fk * m / k) ** 2
    return (r - fm ** 2) / (k ** 2 * fm ** 2 - m ** 2 * r)


def spectrum(x: np.ndarray, sr: int, cfg: CriSettings) -> tuple[np.ndarray, float]:
    """(magnitudes, bin width in Hz)."""
    x = x[:cfg.mat_n_fft]
    return np.abs(np.fft.rfft(x * np.blackman(len(x)), n=cfg.mat_n_fft)), sr / cfg.mat_n_fft


def _peak(mag: np.ndarray, df: float, f: float, half: float, threshold: float) -> float | None:
    """Highest peak within +-half Hz of f and above the threshold, refined with a parabola through three bins."""
    a, b = max(1, math.ceil((f - half) / df)), min(len(mag) - 2, int((f + half) / df))
    peaks = [j for j in range(a, b + 1) if mag[j] > mag[j - 1] and mag[j] >= mag[j + 1]]
    if not peaks:
        return None
    j = max(peaks, key=lambda i: mag[i])
    if mag[j] < threshold:
        return None
    y0, y1, y2 = mag[j - 1:j + 2]
    return float((j + 0.5 * (y0 - y2) / (y0 - 2.0 * y1 + y2)) * df)


def mat(mag: np.ndarray, df: float, f0_init: float, B_init: float, cfg: CriSettings) -> tuple[float, float, int] | None:
    """(f0, B, number of partials found); None when the first two partials are not found.  [M] Sec. 2.2, with the start of
    [P] Sec. 4.2: partials 1 and 2 are looked for where f0_init AND B_init put them."""
    threshold = float(mag.mean())                                   # [M]: average of the magnitude spectrum
    half = max(cfg.mat_band_f0 * f0_init, cfg.mat_min_band_bins * df)
    found: dict[int, float] = {}
    Bs: list[float] = []
    f0s: list[float] = []

    def predict(k, f0, B):
        s = 1.0 + B * k * k
        return k * f0 * math.sqrt(s) if s > 0 else -1.0

    def f0_of(k, B):
        s = 1.0 + B * k * k                                         # [M] Eq. 6; a wrong peak can make the median B negative
        return found[k] / (k * math.sqrt(s)) if s > 0 else found[k] / k

    k = 1
    while True:
        f = predict(k, f0_init, B_init) if k <= 2 else predict(k, float(np.median(f0s)), float(np.median(Bs)))
        p = _peak(mag, df, f, half, threshold) if 0 < f < (len(mag) - 2) * df else None
        if p is None:
            break
        for m, fm in found.items():                                 # [M] Eq. 9: every pair of partials, (K^2 - K)/2 values
            Bs.append(b_from_two_partials(fm, m, p, k))
        found[k] = p
        if k == 2:
            f0s = [f0_of(1, Bs[0]), f0_of(2, Bs[0])]
        elif k > 2:
            f0s.append(f0_of(k, float(np.median(Bs))))
        k += 1
    if len(found) < 2:
        return None
    return float(np.median(f0s)), float(np.median(Bs)), len(found)


# ------------------------------------------------------------------------------------------------------------ the curve
def tune(load, midis, f0_start: dict[int, float], b_stored: dict[int, float], skip: set[int], cfg: CriSettings,
         m: MeasurementSettings, t: TuningSettings) -> tuple[dict[int, float], dict[int, dict], list[int], dict[int, list]]:
    """load(midi) -> (samples, rate).  Returns ({midi: f0 deviation in cents, A4 = 0}, per-note MAT results, notes whose B is
    the stored one, {midi: reasons: why there is no value, or why its B is the stored one}).  A key whose intervals disagree
    has its MAT results but no value: it is not a reference for later keys and its B starts no other measurement."""
    et = lambda n: 440.0 * 2.0 ** ((n - 69) / 12.0)  # noqa: E731
    midis = set(midis) - set(skip)
    tuned: dict[int, tuple[float, float]] = {}
    per_note: dict[int, dict] = {}
    filled, notes = [], {}

    def measure(n) -> float | None:
        near = min(tuned, key=lambda q: abs(q - n), default=None)   # [T] Sec. 5: B of a nearby key that is already tuned
        x, sr = load(n)
        mag, df = spectrum(x, sr, cfg)
        r = mat(mag, df, f0_start.get(n) or et(n), tuned[near][1] if near is not None else cfg.b_start, cfg)
        failed = None
        if r is None:
            failed = reason("partials_not_found")
        elif not b_plausible(r[1], n, m, t):
            r, failed = None, reason("mat_b_implausible", B=r[1])
        B = r[1] if r else b_stored.get(n)
        if r is None:
            notes[n] = [failed, reason("stored_b_used" if B else "no_b_available")]
            if B:
                filled.append(n)
        per_note[n] = {"f0_mat": r[0] if r else None, "B_mat": B, "partials": r[2] if r else 0}
        return B

    B = measure(A4) if A4 in midis else None
    if B is None:
        raise ValueError("Not enough notes yet. This method tunes every key from A4, and A4 has no usable recording.")
    tuned[A4] = (et(A4), B)
    for n, refs in tuning_order():
        if n not in midis:
            continue
        refs = [r for r in refs if r in tuned]
        if not refs:
            notes[n] = [reason("no_reference_key")]
            continue
        B = measure(n)
        if B is None:
            continue
        own = [target_f0(n, B, tuned, (r,)) for r in refs]        # each interval's own answer; one interval can't disagree
        spread = 1200.0 * math.log2(max(own) / min(own))
        if spread > cfg.max_interval_spread_cents:
            notes[n] = notes.get(n, []) + [reason("intervals_disagree", cents=spread)]
            if n in filled:
                filled.remove(n)
            continue
        tuned[n] = (target_f0(n, B, tuned, refs), B)
    return {n: 1200.0 * math.log2(f / et(n)) for n, (f, _) in sorted(tuned.items())}, per_note, sorted(filled), notes
