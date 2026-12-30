"""The committed fixtures in shared/golden/ are what the engine says now (see evaluation/golden.py)."""
import json

import numpy as np
import pytest

from engine.pitch import measure_pitch
from evaluation import golden


pytestmark = pytest.mark.xdist_group("golden")            # one worker, so that the fixtures are generated once


@pytest.fixture(scope="module")
def files():
    return golden.generate()


def test_committed_golden_fixtures_match_the_engine(files):
    diff = golden.differences(files)
    assert not diff, ("engine output changed; if on purpose run `python -m evaluation.golden` and commit what it wrote: "
                      + "; ".join(diff))


def test_committed_settings_and_answers_are_exact(files):
    """The tolerance above is for measured numbers; a limit of 1e-6 has to be right to the last digit."""
    for rel in (golden.PORT_SETTINGS_FILE, golden.CURVE_PAGE_FILE, *(golden.API_FIXTURES + name for name in golden.api_fixtures())):
        assert json.loads(files[rel]) == json.loads((golden.GOLDEN_DIR / rel).read_text()), rel


def test_generation_is_deterministic(files):
    """One noisy signal made and measured again, to the byte: the seeds hold.  (The whole set is compared with the
    committed files above, which were written by another run.)"""
    spec = next(s for s in golden.SIGNALS if s[0] == "treble_E6_noisy")
    audio: dict[str, bytes] = {}
    again = golden._signal(spec, golden.MeasurementSettings(), audio)
    assert audio["audio/treble_E6_noisy.wav"] == files["audio/treble_E6_noisy.wav"]
    assert again == next(s for s in json.loads(files["pitch.json"])["signals"] if s["name"] == spec[0])


def test_beat_rates_reproduce_the_frontend_hand_values():
    first = golden.beat_rates_fixture()["cases"][0]                    # A4, B 1e-3, both notes in ET
    assert [r["beat_hz"] for r in first["rows"]] == pytest.approx([1.3184, 4.7821, 4.1243, 7.8001, 38.3429], abs=1e-4)


def test_partial_fixture_is_self_consistent():
    for c in golden.partials_fixture()["cases"]:
        if c["B_model"] == c["B_played"]:
            assert c["cents_vs_model"] == pytest.approx([c["f0_offset_cents"]] * 12, abs=2e-4)


def test_pitch_fixture_recovers_the_truth_within_engine_accuracy(files):
    meta = json.loads(files["pitch.json"])
    for s in meta["signals"]:
        e, t = s["engine"], s["truth"]
        assert e["status"] == "ok"
        assert abs(e["cents_deviation"] - t["offset_cents"]) < 0.5, s["name"]
        assert abs(e["B"] / t["B"] - 1) < 0.02, s["name"]
        assert e["n_windows"] >= 3 and len(e["window_f0_hz"]) == e["n_windows"]


def test_live_meter_reads_the_whole_keyboard_curve_on_target(files):
    """Target and meter agree (PIT-11, PIT-13): a treble tone whose partial 1 is exactly where the Zweving curve
    wants it must read as on target, also on a piano whose B is 1.5 times the usual.  The meter is given the model's B of
    the key; without it, it assumes the prior's and agrees only within what is unknown about B there.  The port's test
    reads the same file."""
    d = json.loads(files["target_meter.json"])
    t = np.arange(int(d["duration_s"] * d["sample_rate"])) / d["sample_rate"]
    off = {}
    for c in d["cases"]:
        tone = 0.5 * np.exp(-t / d["decay_tau_s"]) * np.sin(2 * np.pi * c["f1_hz"] * t)
        fit = measure_pitch(tone, d["sample_rate"], c["f_et_hz"], key_b=c["key_b"])
        read = 1200 * np.log2(fit.f0_hz / c["f_et_hz"]) - c["target_cents"]
        if abs(read) > c["tolerance_cents"]:
            off[c["midi"], c["piano"], c["key_b"]] = (round(float(read), 2), c["tolerance_cents"])
    assert not off, f"meter off the curve's target (midi: cents, allowed): {off}"
