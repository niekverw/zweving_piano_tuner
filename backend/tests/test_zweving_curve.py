"""engine/zweving_curve.py: the line of B, the octaves from it, and that the file works on its own."""
import math
import shutil
import subprocess
import sys
from dataclasses import replace

import numpy as np
import pytest

from engine import zweving_curve as zc
from engine.railsback import octave_delta_cents
from engine.zweving_curve import (CurveSettings, double_octave_step, double_octave_weight, fit_b_model, model_b, pair_weights,
                                  smooth_break_echoes, stretch_curve, zweving_curve)

CFG = CurveSettings()
TRUE = dict(ab=-0.09, cb=math.log(6e-4), at=0.065, ct=math.log(3.5e-4), break_midi=None, delta=0.0)


def synth_b(noise=0.0, seed=1, params=TRUE, keys=range(21, 109)):
    rng = np.random.default_rng(seed)
    return {m: float(model_b(params, m) * math.exp(rng.normal(0, noise))) for m in keys}


def test_fit_recovers_known_parameters():
    b = synth_b(0.0)
    fit = fit_b_model(b, {m: "high" for m in b}, CFG)
    for m in range(21, 109, 7):
        assert float(model_b(fit.params, m)) == pytest.approx(b[m], rel=0.02)
    noisy = synth_b(0.12, seed=3)
    fit = fit_b_model(noisy, {m: "high" for m in noisy}, CFG)
    err = [abs(math.log(float(model_b(fit.params, m)) / model_b(TRUE, m))) for m in range(21, 109)]
    assert np.median(err) < 0.06 and max(err) < 0.25
    assert fit.break_info.get("accepted") is not True            # no step in the data: none accepted


def test_break_found_where_the_step_is():
    p = dict(TRUE, break_midi=42, delta=0.7)
    b = synth_b(0.05, seed=2, params=p)
    fit = fit_b_model(b, {m: "high" for m in b}, CFG)
    assert fit.break_info["accepted"] and abs(fit.break_info["best_midi"] - 42) <= 2
    assert fit.params["delta"] == pytest.approx(0.7, abs=0.2)
    small = synth_b(0.05, seed=2, params=dict(p, delta=0.35))            # as large as the steps that aren't real (MB-09)
    info = fit_b_model(small, {m: "high" for m in small}, CFG).break_info
    assert info["relative_gain"] > CFG.break_min_gain and not info["accepted"]


def test_one_outlier_has_little_influence_and_is_flagged():
    b = synth_b(0.05, seed=4)
    conf = {m: "high" for m in b}
    base = zweving_curve(b, conf)
    bad = dict(b)
    bad[60] = b[60] * 12
    r = zweving_curve(bad, conf)
    diff = [abs(r.cents[m] - base.cents[m]) for m in b]
    assert max(diff) < 1.0     # Huber: a x12 outlier moves the curve by under 1 cent (a plain least-squares fit: see MB-02)
    assert r.fit.per_note[60]["anomaly"]
    assert not any(v["anomaly"] for m, v in base.fit.per_note.items())


def test_low_confidence_notes_count_less():
    """Every other key from C6 up read at twice its B: marked "low", they move the curve far less than marked "high"."""
    b = synth_b(0.0)
    wrong = range(88, 109, 2)
    right = zweving_curve({m: v for m, v in b.items() if m not in wrong})
    bad = {m: v * 2 if m in wrong else v for m, v in b.items()}

    def moved(confidence):
        r = zweving_curve(bad, {m: confidence if m in wrong else "high" for m in bad})
        return max(abs(r.cents[m] - right.cents[m]) for m in right.cents)
    assert moved("low") < 0.25 * moved("high")


def test_stretch_zero_is_a_pure_2_to_1_curve():
    cfg = CurveSettings(stretch=0.0)
    B = lambda m: float(model_b(TRUE, m))        # noqa: E731
    dev = stretch_curve(B, cfg)
    assert dev[69] == 0.0 and set(range(21, 109)) <= set(dev)
    for m in range(21, 97):
        assert dev[m + 12] - dev[m] == pytest.approx(octave_delta_cents(B(m), B(m + 12)), abs=1e-9)


def test_stretch_widens_and_weights():
    B = lambda m: float(model_b(TRUE, m))        # noqa: E731
    d0, d1, d2 = (stretch_curve(B, CurveSettings(stretch=s)) for s in (0.0, 1.0, 1.5))
    assert d1[21] < d0[21] < 0 and d2[21] < d1[21]                        # bass wider (flatter) with stretch
    assert d0[100] - d0[88] == pytest.approx(sum(600 * math.log2((1 + 4 * B(m)) / (1 + B(m + 12))) for m in (88,)))   # stretch 0: pure 2:1
    assert pair_weights(90, CFG.pair_anchors, 1.0) == [1.0, 0.0, 0.0, 0.0]
    assert pair_weights(30, CFG.pair_anchors, 1.0) == pair_weights(36, CFG.pair_anchors, 1.0) == [0.0, 0.0, 1.0, 0.0]   # 6:3 from C2 down
    assert pair_weights(46.5, CFG.pair_anchors, 1.0) == pytest.approx([0.0, 0.5, 0.5, 0.0])  # halfway from there to the 4:2 of A3
    assert pair_weights(63, CFG.pair_anchors, 1.0)[0] == pytest.approx(0.35)                  # ... then towards the 0.7/0.3 of A4
    assert pair_weights(57, CFG.pair_anchors, 1.0)[1] == 1.0               # the A3-A4 octave is 4:2 (EPT)
    assert sum(pair_weights(63, CFG.pair_anchors, 1.0)) == pytest.approx(1.0)


def test_bass_lines_up_the_sixth_partial_with_the_third():
    """MB-12: 6:3 from C2 down, so those two partials are at the same frequency."""
    B = lambda m: float(model_b(TRUE, m))        # noqa: E731
    d = stretch_curve(B, CFG)
    hz = lambda m, n: n * 2 ** ((m - 69) / 12 + d[m] / 1200) * math.sqrt(1 + B(m) * n * n)        # noqa: E731
    for m in (21, 30, 36):
        assert hz(m, 6) == pytest.approx(hz(m + 12, 3), rel=1e-12)
    narrower = replace(CFG, pair_anchors=((57, 0, 1, 0, 0), *CFG.pair_anchors[2:]))                # 4:2 through the whole bass
    assert stretch_curve(B, narrower)[21] > d[21]


def test_treble_blend_is_continuous_and_stretch_scales_the_double_octave():
    """MB-06: above C6 the curve mixes the octave chain with the 4:1 double-octave chain, weight 0 at C6 to 0.5 at C7."""
    a = CFG.double_octave_anchors
    assert [double_octave_weight(t, a) for t in (60, 84, 90, 96, 108)] == pytest.approx([0.0, 0.0, 0.25, 0.5, 0.5])
    B = lambda m: float(model_b(TRUE, m))        # noqa: E731
    steps = [double_octave_weight(t + 1, a) - double_octave_weight(t, a) for t in range(60, 108)]
    assert max(steps) <= 0.5 / 12 + 1e-12                                  # no step in the taper
    d0, d1 = (stretch_curve(B, CurveSettings(stretch=s)) for s in (0.0, 1.0))
    for t in (85, 96, 108):
        assert abs(d1[t] - d1[t - 1] - (d1[t - 1] - d1[t - 2])) < 6        # smooth in key-to-key steps
    pure = sum(600 * math.log2((1 + 4 * B(m)) / (1 + B(m + 12))) for m in (72, 84))
    assert double_octave_step(B, 72, 0.0) == pytest.approx(pure)            # stretch 0: the double octave is two pure octaves
    assert double_octave_step(B, 72, 1.0) == pytest.approx(600 * math.log2((1 + 16 * B(72)) / (1 + B(96))))
    assert d1[108] > d0[108]                                                # stretch widens the treble too


def test_echoes_of_the_break_are_spread_but_the_break_stays():
    b = synth_b(0.0, params=dict(TRUE, break_midi=53, delta=0.75))
    conf = {m: "high" for m in b}
    plain, even = (zweving_curve(b, conf, replace(CFG, break_echo_smoothing=a)) for a in (0.0, 1.0))
    assert plain.fit.params["break_midi"] == 53
    d, s = plain.cents, even.cents

    def jump(c, e):                                                  # the step at e beyond the slope around it
        return (c[e] - c[e - 1]) - 0.5 * ((c[e + 1] - c[e]) + (c[e - 1] - c[e - 2]))
    for e in (41, 29):
        assert jump(d, e) < -1.0                                     # the echo ...
        assert abs(jump(s, e)) < 0.05 * abs(jump(d, e))              # ... is gone
    assert all(s[m] == d[m] for m in range(47, 109))                 # the break itself and everything above
    assert max(abs(s[m] - d[m]) for m in b) <= 0.5 * max(abs(jump(d, e)) for e in (41, 29))
    assert smooth_break_echoes(d, None, 1.0) == d and smooth_break_echoes(d, 53, 0.0) == d


def test_the_file_works_on_its_own(tmp_path):
    """Copied to an empty folder, its own example gives what it says."""
    shutil.copy(zc.__file__, tmp_path)
    run = subprocess.run([sys.executable, "-m", "doctest", "zweving_curve.py"], cwd=tmp_path, capture_output=True, text=True)
    assert run.returncode == 0, run.stdout + run.stderr
