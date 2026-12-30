"""Is one note two strings at different pitches?  (docs/deviations.md Q-02)

Every partial of an out-of-tune unison is a PAIR of peaks the same number of cents apart, on the same scale for all
partials.  Single partials can be double for other reasons (false beats, the two polarisations of one string), so
the verdict needs most of the audible partials to be double with a similar gap.  One string can also be double on most
of its high partials; that gap grows with the partial number from about nothing, while two strings already differ at
partial 1."""
from __future__ import annotations

import numpy as np
from scipy.signal import find_peaks
from scipy.stats import theilslopes

from .settings import QualitySettings


def unison_split_cents(segment: np.ndarray, sr: int, f0_hz: float, B: float | None,
                       settings: QualitySettings | None = None) -> float | None:
    """Median gap in cents between the two strings, or None when the note does not look split (or has too few
    partials to tell)."""
    q = settings or QualitySettings()
    x = np.asarray(segment, float)
    if len(x) < sr // 2:
        return None
    n_fft = 1 << int(np.ceil(np.log2(len(x) * 4)))
    mag = np.abs(np.fft.rfft((x - x.mean()) * np.hanning(len(x)), n_fft))
    df = sr / n_fft
    resolution_hz = 2.0 * sr / len(x)                     # half the main lobe of the Hann window: closer peaks merge
    tested, gaps, doubles = 0, [], []                     # doubles: (partial, smallest gap resolved there, gap)
    for n in range(1, q.unison_max_partial + 1):
        f = n * f0_hz * np.sqrt(1 + (B or 0.0) * n * n)
        if f > min(q.unison_f_max_hz, 0.45 * sr):
            break
        resolved = 1200 * np.log2(1 + resolution_hz / f)
        w = 2 ** (q.unison_window_cents / 1200)
        lo, hi = int(f / w / df), int(f * w / df) + 1
        pk, _ = find_peaks(mag[lo:hi])
        if len(pk) == 0:
            continue
        counts = resolved <= q.unison_min_gap_cents       # else the smallest gap we report is not resolved here
        tested += counts
        top = pk[np.argmax(mag[lo:hi][pk])]
        level = mag[lo:hi][pk]
        far = (np.abs(pk - top) * df >= resolution_hz) & (level >= mag[lo + top] * 10 ** (-q.unison_max_level_diff_db / 20))
        if far.any():
            other = pk[far][np.argmax(level[far])]
            g = abs(1200 * np.log2((lo + other) / (lo + top)))
            doubles.append((n, resolved, g))
            if counts:
                gaps.append(g)
    gaps = [g for g in gaps if g >= q.unison_min_gap_cents]
    if tested < q.unison_min_partials or len(gaps) < q.unison_min_share * tested:
        return None
    gap = float(np.median(gaps))
    similar = sum(abs(g - gap) <= q.unison_gap_tolerance * gap for g in gaps)
    if similar < q.unison_min_share * tested:
        return None
    line = [(n, g) for n, resolved, g in doubles if resolved <= gap]     # also the low partials that can show THIS gap
    return gap if _gap_at_first_partial(line) >= (1 - q.unison_gap_tolerance) * gap else None


def _gap_at_first_partial(points: list[tuple[int, float]]) -> float:
    """The robust (Theil-Sen) line through (partial number, gap), read at partial 1."""
    slope, intercept, *_ = theilslopes([g for _, g in points], [n for n, _ in points])
    return float(intercept + slope)
