"""Pure, method-independent metrics (no engine imports).

Conventions
-----------
* `dev[m]`  = tuning deviation in cents of the note's model fundamental f0 relative to 12-ET (A4=440):
              f0_tuned(m) = f_ET(m) * 2**(dev[m]/1200).   (This is what Railsback and CRI return; for entropy the
              convention is ambiguous, see report.)
* `B[m]`    = true inharmonicity of key m; partial n: f_n = n*f0*sqrt(1+B*n^2).
* A "j-th order octave coincidence" (2j:j) matches partial 2j of the lower note with partial j of the octave above
  (j=1: 2:1, j=2: 4:2, j=3: 6:3).
"""
from __future__ import annotations

import math
from typing import Mapping

import numpy as np

REGISTERS = {"bass A0-E2": (21, 40), "tenor F2-C4": (41, 60), "mid C#4-G#5": (61, 80), "treble A5-C8": (81, 108)}


def cents(a, b):
    """1200*log2(a/b)."""
    return 1200.0 * np.log2(np.asarray(a, float) / np.asarray(b, float))


def f_et(m) -> np.ndarray:
    return 440.0 * 2.0 ** ((np.asarray(m, float) - 69.0) / 12.0)


def partial_hz(f0: float, B: float, n: int) -> float:
    return n * f0 * math.sqrt(1.0 + B * n * n)


def register_of(m: int) -> str:
    for name, (lo, hi) in REGISTERS.items():
        if lo <= m <= hi:
            return name
    return "other"


# ---------------------------------------------------------------- estimator errors
def summarize_errors(err: Mapping[int, float | None], fail_thresh: float) -> dict:
    """err: midi -> signed error (None = estimator produced nothing/invalid).  Failure = None or |err| > thresh."""
    out = {}
    groups = {"all": (21, 108), **REGISTERS}
    for name, (lo, hi) in groups.items():
        keys = [m for m in err if lo <= m <= hi]
        vals = [err[m] for m in keys]
        ok = np.array([v for v in vals if v is not None and np.isfinite(v)], float)
        n = len(keys)
        fails = sum(1 for v in vals if v is None or not np.isfinite(v) or abs(v) > fail_thresh)
        if len(ok) == 0:
            out[name] = {"n": n, "fail_rate": 1.0 if n else float("nan")}
            continue
        a = np.abs(ok)
        out[name] = {"n": n, "fail_rate": fails / n, "median_abs": float(np.median(a)), "mean_abs": float(a.mean()),
                     "p90_abs": float(np.percentile(a, 90)), "bias_median": float(np.median(ok))}
    return out


# ---------------------------------------------------------------- reference curves implied by true B
def octave_delta_cents(B_low: float, B_up: float, j: int = 1) -> float:
    """dev(upper) - dev(lower) that makes partial 2j of the lower note coincide with partial j of the upper note.
    Derivation: 2j*f0l*sqrt(1+4j^2*Bl) = j*f0u*sqrt(1+j^2*Bu) and f0u/f0l = 2*10^(delta/1200) in ET terms
    => delta = 1200*log2( sqrt(1+4j^2*Bl) / sqrt(1+j^2*Bu) )."""
    return 600.0 * math.log2((1.0 + 4.0 * j * j * B_low) / (1.0 + j * j * B_up))


def reference_curve(B: Mapping[int, float], j: int, anchor_lo: int = 60, anchor_hi: int = 71) -> dict[int, float]:
    """Stretched-ET target implied by TRUE B for octave type (2j:j).  Each pitch class is anchored at 0 cents in
    the octave MIDI anchor_lo..anchor_hi (contains A4=69) and chained outward by pure (2j:j) octaves."""
    dev: dict[int, float] = {}
    for m in range(anchor_lo, anchor_hi + 1):
        if m in B:
            dev[m] = 0.0
    for m in range(anchor_hi + 1, max(B) + 1):          # upward
        if m - 12 in dev and m in B and (m - 12) in B:
            dev[m] = dev[m - 12] + octave_delta_cents(B[m - 12], B[m], j)
    for m in range(anchor_lo - 1, min(B) - 1, -1):      # downward
        if m + 12 in dev and m in B and (m + 12) in B:
            dev[m] = dev[m + 12] - octave_delta_cents(B[m], B[m + 12], j)
    return dev


def curve_distance(dev: Mapping[int, float], ref: Mapping[int, float], per_register: bool = True,
                   remove_offset: bool = False) -> dict:
    """RMS / max |dev-ref| (cents) over common keys, overall and per register."""
    out = {}
    groups = {"all": (21, 108), **(REGISTERS if per_register else {})}
    for name, (lo, hi) in groups.items():
        keys = [m for m in dev if m in ref and lo <= m <= hi and dev[m] is not None]
        if not keys:
            continue
        d = np.array([dev[m] - ref[m] for m in keys], float)
        if remove_offset:
            d = d - d.mean()
        out[name] = {"n": len(keys), "rms": float(np.sqrt(np.mean(d ** 2))), "max_abs": float(np.abs(d).max()),
                     "mean": float(d.mean())}
    return out


# ---------------------------------------------------------------- beat rates from TRUE partials after tuning
def octave_beat(dev: Mapping[int, float], B: Mapping[int, float], m: int, j: int = 1) -> tuple[float, float] | None:
    """(mismatch cents, beat Hz) between partial 2j of note m and partial j of note m+12 for applied tuning dev."""
    if m not in dev or m + 12 not in dev or m not in B or m + 12 not in B:
        return None
    fl = float(f_et(m)) * 2 ** (dev[m] / 1200.0)
    fu = float(f_et(m + 12)) * 2 ** (dev[m + 12] / 1200.0)
    a, b = partial_hz(fl, B[m], 2 * j), partial_hz(fu, B[m + 12], j)
    return float(cents(a, b)), float(abs(a - b))


def interval_beat(dev: Mapping[int, float], B: Mapping[int, float], m: int, semis: int, p: int, q: int):
    """Beat of partial p of lower note m vs partial q of the note `semis` above (e.g. fifth 3:2)."""
    u = m + semis
    if m not in dev or u not in dev or m not in B or u not in B:
        return None
    fl = float(f_et(m)) * 2 ** (dev[m] / 1200.0)
    fu = float(f_et(u)) * 2 ** (dev[u] / 1200.0)
    a, b = partial_hz(fl, B[m], p), partial_hz(fu, B[u], q)
    return float(cents(a, b)), float(abs(a - b))


def beat_summary(dev: Mapping[int, float], B: Mapping[int, float], j: int = 1) -> dict:
    """RMS octave-mismatch (cents) and mean beat rate (Hz) per register for the (2j:j) coincidence."""
    out = {}
    for name, (lo, hi) in {"all": (21, 96), **REGISTERS}.items():
        vals = [octave_beat(dev, B, m, j) for m in range(lo, min(hi, 96) + 1)]
        vals = [v for v in vals if v is not None]
        if vals:
            c = np.array([v[0] for v in vals])
            h = np.array([v[1] for v in vals])
            out[name] = {"n": len(vals), "rms_cents": float(np.sqrt(np.mean(c ** 2))), "mean_beat_hz": float(h.mean()),
                         "max_beat_hz": float(h.max())}
    return out


def fifth_beat_summary(dev, B, p=3, q=2) -> dict:
    out = {}
    for name, (lo, hi) in {"all": (21, 101), **REGISTERS}.items():
        vals = [interval_beat(dev, B, m, 7, p, q) for m in range(lo, min(hi, 101) + 1)]
        vals = [v for v in vals if v is not None]
        if vals:
            out[name] = {"n": len(vals), "mean_beat_hz": float(np.mean([v[1] for v in vals])),
                         "mean_abs_cents": float(np.mean([abs(v[0]) for v in vals]))}
    return out


# ---------------------------------------------------------------- smoothness / sensitivity
def smoothness(dev: Mapping[int, float]) -> dict:
    """RMS second difference and RMS first-difference of the curve over consecutive semitones (cents).  A smooth
    stretch curve has small second differences; an integer-cent optimiser has a quantisation floor (~0.4 c)."""
    ms = sorted(m for m in dev if dev[m] is not None)
    d2 = [dev[m + 1] - 2 * dev[m] + dev[m - 1] for m in ms if m - 1 in dev and m + 1 in dev]
    d1 = [dev[m + 1] - dev[m] for m in ms if m + 1 in dev]
    return {"rms_second_diff": float(np.sqrt(np.mean(np.square(d2)))) if d2 else float("nan"),
            "rms_first_diff": float(np.sqrt(np.mean(np.square(d1)))) if d1 else float("nan")}


def curve_change(a: Mapping[int, float], b: Mapping[int, float]) -> dict:
    """How much a method's recommended curve changes between two runs/variants (same keys)."""
    ks = [m for m in a if m in b]
    if not ks:
        return {"n": 0}
    d = np.array([a[m] - b[m] for m in ks], float)
    return {"n": len(ks), "rms": float(np.sqrt(np.mean(d ** 2))), "max_abs": float(np.abs(d).max()),
            "mean_shift": float(d.mean()), "rms_after_mean_removed": float(np.sqrt(np.mean((d - d.mean()) ** 2)))}
