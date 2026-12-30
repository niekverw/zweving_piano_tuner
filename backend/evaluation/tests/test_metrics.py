import math

import pytest

from evaluation import metrics as M

B = {m: float(1.2e-4 + 2e-4 * math.exp(0.0925 * (m - 60)) + 8e-4 * math.exp(-0.12 * (m - 21))) for m in range(21, 109)}


def test_cents():
    assert M.cents(880, 440) == pytest.approx(1200)
    assert M.cents(440 * 2 ** (0.25 / 12), 440) == pytest.approx(25.0)


def test_octave_delta_closed_form():
    # direct numeric check: choose f0 values so that 2j-th partial of lower == j-th of upper
    for j in (1, 2, 3):
        bl, bu = 4e-4, 2e-3
        fl = 100.0
        want_fu = 2 * j * fl * math.sqrt(1 + 4 * j * j * bl) / (j * math.sqrt(1 + j * j * bu))
        delta = M.octave_delta_cents(bl, bu, j)
        assert 1200 * math.log2(want_fu / (2 * fl)) == pytest.approx(delta, abs=1e-9)


@pytest.mark.parametrize("j", [1, 2, 3])
def test_perfect_answer_scores_zero(j):
    ref = M.reference_curve(B, j)
    assert ref[65] == 0.0 and ref[69] == 0.0
    d = M.curve_distance(ref, ref)
    assert d["all"]["rms"] == 0.0
    bs = M.beat_summary(ref, B, j)
    assert bs["all"]["rms_cents"] < 1e-9 and bs["all"]["mean_beat_hz"] < 1e-9
    # the other octave types are NOT zero for the same curve (the measure is not trivially satisfied)
    other = 1 if j != 1 else 2
    assert M.beat_summary(ref, B, other)["all"]["rms_cents"] > 0.05


def test_wrong_answer_scores_badly():
    ref = M.reference_curve(B, 1)
    et = {m: 0.0 for m in B}
    neg = {m: -v for m, v in ref.items()}
    assert M.curve_distance(et, ref)["treble A5-C8"]["rms"] > 2
    assert M.beat_summary(et, B, 1)["treble A5-C8"]["rms_cents"] > 2
    assert M.curve_distance(neg, ref)["all"]["rms"] > M.curve_distance(et, ref)["all"]["rms"]
    assert M.beat_summary(neg, B, 1)["all"]["rms_cents"] > M.beat_summary(et, B, 1)["all"]["rms_cents"]


def test_half_stretch_halves_error():
    ref = M.reference_curve(B, 1)
    half = {m: 0.5 * v for m, v in ref.items()}
    e1 = M.curve_distance(half, ref)["all"]["rms"]
    e0 = M.curve_distance({m: 0.0 for m in ref}, ref)["all"]["rms"]
    assert e1 == pytest.approx(e0 / 2, rel=1e-9)


def test_beat_hz_matches_hand_calc():
    dev = {m: 0.0 for m in B}
    cents_mis, hz = M.octave_beat(dev, B, 48, 1)
    fl, fu = 440 * 2 ** ((48 - 69) / 12), 440 * 2 ** ((60 - 69) / 12)
    a = 2 * fl * math.sqrt(1 + 4 * B[48]); b = fu * math.sqrt(1 + B[60])
    assert hz == pytest.approx(abs(a - b)) and cents_mis == pytest.approx(1200 * math.log2(a / b))


def test_summarize_errors_failure_counting():
    err = {40: 1.0, 41: -2.0, 42: None, 43: 50.0, 90: 0.5}
    s = M.summarize_errors(err, fail_thresh=10)
    assert s["all"]["n"] == 5 and s["all"]["fail_rate"] == pytest.approx(2 / 5)
    assert s["treble A5-C8"]["fail_rate"] == 0.0 and s["bass A0-E2"]["median_abs"] == pytest.approx(1.0)
    assert s["tenor F2-C4"]["n"] == 3 and s["tenor F2-C4"]["fail_rate"] == pytest.approx(2 / 3)


def test_smoothness_and_change():
    lin = {m: 0.3 * m for m in range(30, 60)}
    assert M.smoothness(lin)["rms_second_diff"] == pytest.approx(0.0, abs=1e-9)
    zig = {m: (1.0 if m % 2 else -1.0) for m in range(30, 60)}
    assert M.smoothness(zig)["rms_second_diff"] == pytest.approx(4.0)
    c = M.curve_change({1: 5.0, 2: 7.0}, {1: 0.0, 2: 0.0})
    assert c["mean_shift"] == 6.0 and c["rms_after_mean_removed"] == pytest.approx(1.0)
