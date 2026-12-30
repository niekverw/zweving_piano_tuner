"""Stretch tuning from per-note inharmonicity B ("2:1 octave" rule), using EVERY note's own B.

What is theory and what is our numerical choice
-----------------------------------------------
THEORY (the 2:1 octave rule; the equation is elementary, the attribution is not verified here): to remove the
beating of an octave, partial 2 of the lower note must coincide with partial 1 of the upper one:

    2 * f0_m * sqrt(1 + 4*B_m)  =  f0_{m+12} * sqrt(1 + B_{m+12}),     f0_m = f_ET(m) * 2**(dev_m/1200)

so, with f_ET(m+12) = 2 f_ET(m),

    dev_{m+12} - dev_m  =  1200 * log2( sqrt(1+4 B_m) / sqrt(1+B_{m+12}) )  =  600 * log2((1+4B_m)/(1+B_{m+12}))

(the upper note is SHARPER than the lower one).  The old code used 300*log2(...) (the factor 600 was applied to
ln(sqrt(.)) / ln 2, i.e. half the required value) and described the sign the wrong way round.

OUR NUMERICAL CHOICE (the rule above fixes only the 12 octave CHAINS m, m+12, m+24, ... relative to each other
inside one pitch class; it says nothing about how the 12 chains sit relative to one another):
we solve one linear least-squares problem over all keys

    minimise   w_oct^2 * sum_m ( dev_{m+12} - dev_m - D_m )^2     (every octave pair where BOTH B are known)
             + w_smooth^2 * sum_m ( dev_{m+1} - 2 dev_m + dev_{m-1} )^2
    subject to dev_anchor = 0     (A4 = MIDI 69 = 440 Hz; nearest recorded note if A4 is missing)

w_oct = 1, w_smooth = 0.01 (cents^-1): the octave equations are satisfied to ~0.01 cent wherever they exist, the
smoothness term only decides what the octave rule leaves open (the offsets between pitch classes, and notes whose
octave partner or B is missing).  A smooth curve between pitch classes is an assumption (the 12 chains are tied
together the way a smooth Railsback curve is); it is NOT part of the 2:1 rule.  The old code chained only the pitch
class A and filled every other pitch class by linear interpolation between the A's.

No note's B is invented: a note whose B is None contributes no octave equation.  Notes that are not constrained by
any octave equation (or only through a gap) are reported in `filled`; notes beyond the range covered by octave
equations are extrapolated by the curvature-minimising solution (a straight continuation) and are reported in
`extrapolated`.
"""
from __future__ import annotations

import math
from dataclasses import dataclass, field

import numpy as np

from .settings import RailsbackSettings, MeasurementSettings, TuningSettings, b_plausible
from .tuning_report import reason

# the numbers live in engine/settings.py (RailsbackSettings); these names are the defaults, for readers and tests
_D = RailsbackSettings()
ANCHOR_MIDI = _D.anchor_midi


def octave_delta_cents(b_lower: float, b_upper: float, p: int = 2, q: int = 1) -> float:
    """dev(upper) - dev(lower) that makes partial p of the lower note equal partial q of the upper (cents).
    Default p=2, q=1 is the 2:1 octave: 600*log2((1+4 B_l)/(1+B_u)); the second term is exactly 0.0 then."""
    return 600.0 * math.log2((1.0 + p * p * b_lower) / (1.0 + q * q * b_upper)) + 1200.0 * math.log2(p / (2.0 * q))


def _pair_for(m: int, pairs) -> tuple[int, int]:
    """(p, q) that applies to the octave whose LOWER note is m (last entry with from_midi <= m; first if none)."""
    chosen = pairs[0]
    for entry in pairs:
        if entry[0] <= m:
            chosen = entry
    return chosen[1], chosen[2]


def _reached(m: int, anchor: int, eq_notes: list[int], limit: int) -> bool:
    """True when the steps from the anchor to m, over the notes with an octave equation, are at most `limit` keys each."""
    lo, hi = min(anchor, m), max(anchor, m)
    way = [lo, *(k for k in eq_notes if lo < k < hi), hi]
    return all(b - a <= limit for a, b in zip(way, way[1:]))


@dataclass
class RailsbackResult:
    deviations: dict[int, float]
    used: list[int] = field(default_factory=list)          # notes with at least one octave equation of their own B
    filled: list[int] = field(default_factory=list)        # fixed only by smoothness (no octave equation)
    extrapolated: list[int] = field(default_factory=list)  # outside the span of any octave equation
    anchor: int = ANCHOR_MIDI
    max_octave_residual_cents: float = 0.0
    notes: dict = field(default_factory=dict)
    b_confidence: dict = field(default_factory=dict)       # {midi: "high"|"low"} of the B each note's own equation uses
    low_confidence: list = field(default_factory=list)     # notes whose deviation depends on a low-confidence B (own, or the partner of an octave equation)


def railsback_solve(b_values: dict[int, float | None], w_oct: float | None = None, w_smooth: float | None = None,
                    b_confidence: dict[int, str] | None = None,
                    settings: RailsbackSettings | None = None,
                    measurement: MeasurementSettings | None = None,
                    tuning: TuningSettings | None = None) -> RailsbackResult:
    """b_values: {recorded midi: B or None (None = no valid B)}.  Returns the stretch curve for the recorded notes.
    w_oct / w_smooth override the settings (kept for callers that pass them)."""
    cfg = settings or RailsbackSettings()
    w_oct = cfg.w_oct if w_oct is None else w_oct
    w_smooth = cfg.w_smooth if w_smooth is None else w_smooth
    anchor_midi = cfg.anchor_midi
    delta = lambda m: octave_delta_cents(b_values[m], b_values[m + 12], *_pair_for(m, cfg.octave_pairs))  # noqa: E731
    recorded = sorted(b_values)
    if not recorded:
        return RailsbackResult({})
    lo, hi = recorded[0], recorded[-1]
    L = hi - lo + 1
    idx = lambda m: m - lo  # noqa: E731

    def valid(m):
        return b_plausible(b_values.get(m), m, measurement, tuning)      # the one rule of the tuning methods (BV-01)

    rows, rhs, in_eq = [], [], set()
    for m in recorded:
        if m + 12 <= hi and valid(m) and valid(m + 12):
            r = np.zeros(L)
            r[idx(m + 12)], r[idx(m)] = w_oct, -w_oct
            rows.append(r)
            rhs.append(w_oct * delta(m))
            in_eq.update((m, m + 12))
    for k in range(1, L - 1):
        r = np.zeros(L)
        r[k - 1], r[k], r[k + 1] = w_smooth, -2 * w_smooth, w_smooth
        rows.append(r)
        rhs.append(0.0)
    anchor = anchor_midi if anchor_midi in b_values else min(recorded, key=lambda m: abs(m - anchor_midi))
    r = np.zeros(L)
    r[idx(anchor)] = cfg.anchor_weight
    rows.append(r)
    rhs.append(0.0)
    A, y = np.array(rows), np.array(rhs)
    # tiny ridge keeps the system defined when L < 3
    sol = np.linalg.lstsq(np.vstack([A, cfg.ridge * np.eye(L)]), np.concatenate([y, np.zeros(L)]), rcond=None)[0]
    dev_all = {m: float(sol[idx(m)]) for m in recorded}

    resid = 0.0
    for m in recorded:
        if m + 12 <= hi and valid(m) and valid(m + 12):
            resid = max(resid, abs(sol[idx(m + 12)] - sol[idx(m)] - delta(m)))
    eq_notes = sorted(in_eq)
    filled = [m for m in recorded if m not in in_eq]
    span_lo, span_hi = (eq_notes[0], eq_notes[-1]) if eq_notes else (None, None)
    extrapolated = [m for m in filled if span_lo is None or m < span_lo or m > span_hi]
    # RB-02: outside the span of the octave equations the curvature penalty only continues a straight line (our numerical
    # choice, not part of the octave rule): such notes get NO value.  The anchor keeps its pinned 0 so the curve stays
    # defined when A4 itself has no octave equation.
    if anchor in extrapolated:
        extrapolated.remove(anchor)
    # RB-05: across a wide hole only the curvature penalty ties the notes to A4, and that says nothing about their level
    far = [m for m in recorded if m not in extrapolated and not _reached(m, anchor, eq_notes, cfg.max_hole_keys)]
    extrapolated = sorted(extrapolated + far)
    dev = {m: v for m, v in dev_all.items() if m not in extrapolated}
    notes = {m: [reason("beyond_data" if m in extrapolated else "no_octave_equation")] for m in filled}
    notes.update({m: [reason("after_hole", keys=cfg.max_hole_keys)] for m in far})
    conf = {m: c for m, c in (b_confidence or {}).items() if m in b_values and valid(m)}
    # a note depends on a low-confidence B if its own B or the B of any octave partner it was equated with is low
    low = set()
    for m in recorded:
        if m + 12 <= hi and valid(m) and valid(m + 12) and (conf.get(m) == "low" or conf.get(m + 12) == "low"):
            low.update((m, m + 12))
    ms = measurement or MeasurementSettings()
    for m in sorted(low - set(far)):
        notes[m] = [reason("low_confidence_b", min_partials=ms.fit_b_min_partials, max_partials=ms.fit_b_high_confidence_partials - 1)]
    return RailsbackResult(deviations=dev, used=[m for m in eq_notes if m not in far], filled=filled, extrapolated=extrapolated, anchor=anchor,
                           max_octave_residual_cents=float(resid), notes=notes, b_confidence=conf, low_confidence=sorted(low))
