import math

import pytest

from engine.railsback import octave_delta_cents, railsback_solve

B = {m: float(1.2e-4 + 2e-4 * math.exp(0.0925 * (m - 60)) + 8e-4 * math.exp(-0.12 * (m - 21))) for m in range(21, 109)}


def true_delta(bl, bu):
    # independent derivation: 2*f0l*sqrt(1+4Bl) = f0u*sqrt(1+Bu), f0u = 2*f0l*2^(d/1200)
    return 1200 * math.log2(math.sqrt(1 + 4 * bl) / math.sqrt(1 + bu))


def test_factor_is_1200_with_sqrt_inside_the_log():
    assert octave_delta_cents(1e-3, 4e-3) == pytest.approx(true_delta(1e-3, 4e-3))


def test_upper_note_is_sharper_and_octaves_are_exact():
    r = railsback_solve(B)
    assert r.deviations[69] == pytest.approx(0.0, abs=1e-6)
    for m in range(21, 97):
        assert r.deviations[m + 12] - r.deviations[m] == pytest.approx(true_delta(B[m], B[m + 12]), abs=0.02)
    assert r.deviations[96] > r.deviations[84] > r.deviations[72] > r.deviations[60]   # stretch grows upwards
    assert r.deviations[21] < r.deviations[45] < r.deviations[69]                      # and downwards is flat
    assert r.max_octave_residual_cents < 0.02


def test_every_notes_own_B_is_used():
    base = railsback_solve(B).deviations
    B2 = dict(B)
    B2[50] = B[50] * 3
    new = railsback_solve(B2).deviations
    assert abs(new[62] - new[50] - true_delta(B2[50], B[62])) < 0.02
    assert abs((new[62] - new[50]) - (base[62] - base[50])) > 0.5


def test_missing_B_is_filled_and_marked_never_invented():
    Bm = dict(B)
    Bm[50] = None
    r = railsback_solve(Bm)
    assert 50 in r.filled and 50 not in r.used
    assert 50 in r.deviations
    # the octave equation that involved note 50 is dropped, the others still hold
    assert r.deviations[63] - r.deviations[51] == pytest.approx(true_delta(B[51], B[63]), abs=0.02)


def test_no_value_beyond_the_last_octave_equation():
    Bm = dict(B)
    for m in (107, 108, 106, 105, 104, 103, 102, 101, 100, 99, 98, 97, 96):
        Bm[m] = None
    r = railsback_solve(Bm)
    assert set(r.extrapolated) >= {107, 108}
    # RB-02: no straight continuation, no value at all; the reason is in the note text
    assert all(m not in r.deviations for m in r.extrapolated)
    assert all(r.notes[m] == [{"code": "beyond_data"}] for m in r.extrapolated)
    assert 95 in r.deviations and 95 not in r.extrapolated


def test_anchor_survives_when_a4_has_no_octave_equation():
    Bm = {m: B[m] for m in range(21, 109)}
    for m in (57, 69, 81):                     # A3, A4, A5 without B: no equation touches A4
        Bm[m] = None
    r = railsback_solve(Bm)
    assert r.deviations[69] == pytest.approx(0.0, abs=1e-6) and 69 in r.filled and 69 not in r.extrapolated
    assert len(r.deviations) > 60
    gone = {m: None for m in range(21, 109)}
    only = railsback_solve({**gone, 69: None})
    assert 69 in only.deviations and only.deviations[69] == 0.0


def test_anchor_is_nearest_recorded_note_when_a4_is_missing():
    sub = {m: B[m] for m in range(21, 109) if m != 69}
    r = railsback_solve(sub)
    assert r.anchor in (68, 70) and r.deviations[r.anchor] == pytest.approx(0.0, abs=1e-3)


def test_no_value_past_a_wide_hole():
    """RB-05: octaves that only the smoothness ties to A4 were up to 80 cents off."""
    def solve(first):
        return railsback_solve({m: B[m] if 50 <= m <= 75 or m >= first else None for m in range(21, 109)})
    assert set(solve(93).deviations) == set(range(50, 109))                  # from D#5 (75) to A6 (93) is 18 keys
    r = solve(94)
    assert set(r.deviations) == set(range(50, 94)) and r.notes[100][0]["code"] == "after_hole" and 100 not in r.used


def test_zero_B_gives_no_stretch():
    r = railsback_solve({m: 1e-12 for m in range(40, 100)})
    assert max(abs(v) for v in r.deviations.values()) < 0.01


def test_provenance_marks_not_measured_and_worker_survives_missing_values():
    from engine.core import AnalysisEngine
    from engine.tuning_report import note_provenance
    Bm = {m: B[m] for m in range(40, 90)}
    for m in range(80, 90):
        Bm[m] = None
    r = AnalysisEngine().optimize_tuning_from_paths_railsback({m: "x" for m in Bm}, "railsback_best", Bm, {})
    prov = note_provenance(r, sorted(Bm))
    assert all(prov[m]["status"] == "not_measured" and not prov[m]["has_deviation"] for m in range(81, 90))
    assert prov[85]["reasons"] == [{"code": "beyond_data"}] and prov[60]["status"] == "used"
