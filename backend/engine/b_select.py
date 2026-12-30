"""The one place that decides which B a tuning method uses for a note ("the best B per note").

Used by `railsback_best`, `modelled_b` and the entropy methods; `railsback_pfd` / `railsback_nmf` use the same
plausibility but stay single-source on purpose (they exist to show each estimator as it is).

Steps (settings: `tuning.*`, deviations RB-04, BV-01, ENT-15, B-01):
 1. doubtful notes feed nothing (TUN-01);
 2. each estimator's B must be plausible for its key (`b_plausible`, BV-01);
 3. source "best": the geometric mean when PFD and NMF agree within `tuning.b_agree_ratio`, else PFD, else NMF;
 4. neighbour check ("best" only): a B further than `tuning.b_neighbour_factor` from the median of the other notes around
    it, compared after removing the Young trend (ln of B over the B prior of the key), is an outlier.  The window is
    +-`b_neighbour_keys` keys and grows by 2 up to `b_neighbour_keys_max` until `b_neighbour_min` neighbours exist, so
    the sparse treble gets a wider window than the dense bass.  Outliers are dropped here (the method then treats the
    note as having no B); `neighbour_reference` gives the value its neighbours suggest."""
from __future__ import annotations

import math
from dataclasses import dataclass, field
from statistics import median

from .settings import Settings, b_plausible, b_prior
from .tuning_report import reason


@dataclass
class BSelection:
    values: dict[int, float | None]                                     # B per key the method may use (None = none)
    rejected: dict[int, dict[str, float]] = field(default_factory=dict)  # implausible own values per source
    outliers: dict[int, tuple[float, float]] = field(default_factory=dict)  # key -> (own B, neighbours' B) dropped


def neighbour_reference(B: dict, midi: int, st: Settings) -> float | None:
    """B the neighbours of `midi` suggest (median of their trend-free ln B, put back on the trend of `midi`), or None when
    fewer than `b_neighbour_min` other keys have a B within the window."""
    t, ms = st.tuning, st.measurement
    w = t.b_neighbour_keys
    while True:
        near = [math.log(v / b_prior(k, ms)) for k, v in B.items() if v and k != midi and abs(k - midi) <= w]
        if len(near) >= t.b_neighbour_min:
            return b_prior(midi, ms) * math.exp(median(near))
        if w >= t.b_neighbour_keys_max:
            return None
        w += 2


def is_outlier(b: float, reference: float | None, st: Settings) -> bool:
    return reference is not None and abs(math.log(b / reference)) > math.log(st.tuning.b_neighbour_factor)


def b_reasons(sel: BSelection, m: int) -> list[dict]:
    """For the per-note account: the B values the selection refused for note m."""
    out = []
    if m in sel.rejected:
        out.append(reason("own_b_implausible", values=sel.rejected[m]))
    if m in sel.outliers:
        own, ref = sel.outliers[m]
        out.append(reason("own_b_outlier", B=own, neighbours_B=ref, ratio=own / ref))
    return out


def select_b(b_pfd: dict, b_nmf: dict, midis, st: Settings, source: str = "best", doubtful=None) -> BSelection:
    """B per key in `midis` for a method; `source` is "pfd", "nmf" or "best".  See the module docstring."""
    ms, t = st.measurement, st.tuning
    exclude = set(doubtful or ()) if t.exclude_doubtful else set()
    ok = lambda b, k: b_plausible(b, k, ms, t)                                   # noqa: E731
    rejected, P, N = {}, {}, {}
    for m in midis:
        skip = m in exclude
        P[m] = None if skip else (b_pfd.get(m) if ok(b_pfd.get(m), m) else None)
        N[m] = None if skip else (b_nmf.get(m) if ok(b_nmf.get(m), m) else None)
        if not skip:
            r = {s: v for s, v in (("pfd", b_pfd.get(m)), ("nmf", b_nmf.get(m))) if v is not None and not ok(v, m)}
            if r:
                rejected[m] = r
    if source == "pfd":
        return BSelection(P, rejected)
    if source == "nmf":
        return BSelection(N, rejected)
    if source != "best":
        raise ValueError(f"unknown B source {source!r}")
    best = {}
    for m in midis:
        p, n = P[m], N[m]
        best[m] = (math.sqrt(p * n) if max(p, n) / min(p, n) <= t.b_agree_ratio else p) if (p and n) else (p or n)
    out = {}
    if t.b_neighbour_check:
        have = {m: v for m, v in best.items() if v}
        for m, v in have.items():
            ref = neighbour_reference(have, m, st)
            if is_outlier(v, ref, st):
                out[m] = (v, ref)
    return BSelection({m: (None if m in out else v) for m, v in best.items()}, rejected, out)
