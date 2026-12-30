"""engine/b_select.py: the one rule for the B a tuning method uses."""
import math

import pytest

from engine.b_select import select_b, neighbour_reference, is_outlier, b_reasons
from engine.settings import DEFAULT_SETTINGS as ST, b_prior

MIDIS = list(range(80, 109))


def _trend(f=3.0):
    return {m: f * b_prior(m) for m in MIDIS}


def test_keys_sustain_top_keys_are_outliers():
    """Keys Sustain NMF B: 106 = 9.7e-4 and 107 = 4.8e-2 among ~1.5e-2 (behind the dive of railsback_best to -12 c)."""
    nmf = {98: 1.3e-2, 99: 0.0, 100: 8.5e-3, 101: 1.2e-2, 102: 8.4e-5, 103: 1.1e-2, 104: 2e-9, 105: 2.4e-2, 106: 9.7e-4, 107: 4.8e-2}
    sel = select_b({}, nmf, sorted(nmf), ST, "best")
    assert set(sel.outliers) == {106, 107} and sel.values[106] is None and sel.values[107] is None
    assert {102, 104} <= set(sel.rejected)                                      # implausible values are rejected, not outliers
    assert sel.values[105] == pytest.approx(2.4e-2)                             # a consistent neighbour is kept
    assert [r["code"] for r in b_reasons(sel, 107)] == ["own_b_outlier"]


def test_pure_variants_keep_each_source_and_only_check_plausibility():
    pfd = {60: 4e-4, 61: 2e-3, 62: 1e-8, 63: 4e-4, 64: 4e-4, 65: 4e-4}
    nmf = {60: 4e-4, 61: 2e-3, 62: 4e-4, 63: 4e-4, 64: 4e-4, 65: 4e-4}
    m = sorted(pfd)
    sp, sn = select_b(pfd, nmf, m, ST, "pfd"), select_b(pfd, nmf, m, ST, "nmf")
    assert sp.values[62] is None and 62 in sp.rejected and not sp.outliers      # implausible: rejected; no neighbour check
    assert sn.values[61] == 2e-3 and not sn.outliers                            # a neighbour outlier is shown as it is
    assert select_b(pfd, nmf, m, ST, "best").outliers.keys() == {61}


def test_best_prefers_geometric_mean_then_pfd_then_nmf():
    sel = select_b({60: 4e-4, 61: 4e-4, 62: None}, {60: 5e-4, 61: 1e-3, 62: 4e-4}, [60, 61, 62],
                   ST.with_overrides({"tuning.b_neighbour_check": False}), "best")
    assert sel.values[60] == pytest.approx(math.sqrt(4e-4 * 5e-4))             # agree within 1.5
    assert sel.values[61] == 4e-4                                              # disagree: PFD
    assert sel.values[62] == 4e-4                                              # NMF only


def test_doubtful_notes_feed_nothing_and_neighbour_window_grows_in_a_sparse_treble():
    B = {m: 3 * b_prior(m) for m in (90, 94, 98, 102)}                         # 4 keys apart: no neighbour within +-6 ... but 8 reaches
    ref = neighbour_reference(B, 96, ST)
    assert ref == pytest.approx(3 * b_prior(96), rel=1e-6)                     # window grew to +-8, trend removed
    assert neighbour_reference({90: 1e-3}, 96, ST) is None                    # too few neighbours: no verdict
    assert not is_outlier(1e-3, None, ST)
    sel = select_b({60: 4e-4, 61: 9e-3}, {}, [60, 61], ST, "best", doubtful={61: "noisy"})
    assert sel.values[61] is None and 61 not in sel.rejected


def test_trend_is_removed_so_a_steep_treble_is_not_flagged():
    steep = {m: 2e-4 * 2 ** ((m - 60) / 12) for m in range(60, 100)}
    assert not select_b(steep, {}, sorted(steep), ST, "best").outliers
