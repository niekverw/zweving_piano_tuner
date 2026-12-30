"""The Entropy Piano Tuner port (engine/ept.py) against values the program's own C++ code gave (data_ept_program.json)."""
import io
import json
import math
from pathlib import Path

import numpy as np
import pytest
import soundfile as sf

from engine import ept
from engine.settings import EptSettings

from .conftest import make_piano_tone

CFG = EptSettings()
REAL = {int(m): v for m, v in json.loads((Path(__file__).parent / "data_ept_program.json").read_text())["notes"].items()}


def tone(m):
    wav = make_piano_tone(f0=ept.et_freq(m) * 2 ** (((m * 7) % 11 - 5) / 1200), B=4e-4 * 2 ** (abs(m - 48) / 14.0), duration=3.0)
    return sf.read(io.BytesIO(wav))


@pytest.mark.parametrize("m", [21, 26, 33, 34, 45, 46, 57, 69, 80, 84, 95, 102, 107])
def test_pitch_and_b_are_those_of_the_program(m):
    f1, B, _ = ept.analyse_note(*tone(m), m, CFG)
    assert abs(1200 * math.log2(f1 / REAL[m]["f1_hz"])) < 0.05
    assert B == pytest.approx(REAL[m]["B"], rel=0.031, abs=1e-12)          # at most one step (3%) of the scan


def test_b_extrapolation_and_start_curve_are_those_of_the_program():
    B = ept.extrapolate_inharmonicity({m: v["B"] for m, v in REAL.items()}, CFG)
    assert all(B[m] == pytest.approx(v["B_used"], rel=1e-5) for m, v in REAL.items())
    c = ept.start_curve(B)
    assert max(abs(c[m] - v["start_cents"]) for m, v in REAL.items()) < 0.01


def test_a_key_that_was_not_recorded_takes_b_from_the_recorded_keys_around_it():
    B = {m: v["B"] for m, v in REAL.items() if m not in (40, 41)}
    got = ept.extrapolate_inharmonicity(B, CFG)
    assert got[40] == pytest.approx(B[39] ** (2 / 3) * B[42] ** (1 / 3)) and set(got) == set(range(21, 109))


def test_silence_and_noise_do_not_stop_a_run():
    assert ept.analyse_note(np.zeros(44100), 44100, 60, CFG) is None
    assert ept.analyse_note(np.zeros(10), 44100, 60, CFG) is None


def test_the_volume_is_made_constant():
    t = np.arange(3 * 44100) / 44100
    s = ept.preprocess_signal(np.exp(-2 * t) * np.sin(2 * np.pi * 440 * t), 44100)
    rms = lambda a, b: float(np.sqrt(np.mean(s[int(a * 44100):int(b * 44100)] ** 2)))  # noqa: E731
    assert rms(2.0, 2.4) == pytest.approx(rms(0.5, 0.9), rel=0.15)       # unlevelled it would be 20 times weaker


def test_tolerance():
    assert [ept.tolerance(m) for m in (21, 45, 69, 93, 105)] == [30, 15, 5, 15, 30]


def test_mollifier_is_the_normalised_gaussian_of_the_program():
    for f in (30.0, 110.0, 440.0, 2000.0):
        m0 = int(round(float(ept.bin_index(f, CFG))))
        fm = float(ept.bin_freq(m0, CFG))
        dm = int(math.floor(float(ept.bin_index(fm + 55.0 / fm + fm / 2000.0, CFG)) + 0.5)) - m0
        x = np.zeros(CFG.n_bins)
        x[m0] = 1.0
        assert ept.mollify(x, CFG)[m0] == pytest.approx(1.0 / sum(math.exp(-(d / dm) ** 2) for d in range(-3 * dm, 3 * dm + 1)), rel=1e-9)


def test_stop_rule_ends_after_about_a_thousand_rejected_trials():
    state, n = {"last": 0.0, "vel": 0.0}, 0
    while ept.stop_progress(state, n + 1, 100) <= 1.0:
        n += 1
        assert n < 5000
    assert 900 < n < 1300


def test_search_lowers_the_entropy_keeps_a4_and_is_seeded():
    midis = list(range(57, 82))
    S = np.zeros((len(midis), CFG.n_bins))
    for i, m in enumerate(midis):
        for n in (1, 2, 3, 4):
            c = int(5000 + (m - 69) * 100 + 1200 * math.log2(n) + 0.25 * (m - 69) * (n - 1))
            S[i, c - 3:c + 4] = np.exp(-0.5 * np.arange(-3, 4) ** 2)
    start = np.array([0.3 * (m - 69) for m in midis])
    a, ia = ept.search(S, midis, start, 7, CFG)
    b, _ = ept.search(S, midis, start, 7, CFG)
    c, _ = ept.search(S, midis, start, 8, CFG)
    assert (a == b).all() and not (a == c).all()
    assert a[midis.index(69)] == 0 and ia["H_final"] < ia["H_start"] and ia["stopped_by"] == "progress complete"
