"""MAT + CRI (engine/cri.py) against the equations, tables and figures of its sources, and end to end."""
import math
from dataclasses import replace

import numpy as np
import pytest
import soundfile as sf

from engine import cri
from engine.core import AnalysisEngine
from engine.settings import CriSettings, Settings
from evaluation import synth

SR = 44100
CFG = CriSettings()


def test_intervals_are_table_2_of_the_paper():
    table = {12: (0, 2, 1), 7: (-1.96, 3, 2), 5: (1.96, 4, 3), 9: (15.64, 5, 3), 4: (13.69, 5, 4),
             -12: (0, 1, 2), -7: (1.96, 2, 3), -5: (-1.96, 3, 4), -9: (-15.64, 3, 5), -4: (-13.69, 4, 5)}
    for m, (c, k, l) in table.items():
        got = cri.interval(60, 60 + m)
        assert got[:2] == (k, l) and got[2] == pytest.approx(c, abs=0.006), m


def test_order_covers_every_key_once_and_uses_only_tuned_references():
    done = {69}
    for n, refs in cri.tuning_order():
        assert n not in done and set(refs) <= done, n
        assert all(abs(r - n) in cri.RATIOS for r in refs)
        done.add(n)
    assert done == set(range(21, 109))
    order = dict(cri.tuning_order())
    assert order[65] == (53, 56, 58, 60, 61, 69) and order[108] == (96,)                    # F4 (Fig. 7a), C8
    assert order[42] == (49, 54, 58) and order[41] == (48, 53, 57, 60, 65, 69)              # F#2 and F2: where the set grows


def test_without_stiffness_the_result_is_equal_temperament():
    tuned = {69: (440.0, 0.0)}
    for n, refs in cri.tuning_order():
        tuned[n] = (cri.target_f0(n, 0.0, tuned, refs), 0.0)
        assert 1200 * math.log2(tuned[n][0] / (440 * 2 ** ((n - 69) / 12))) == pytest.approx(0, abs=1e-6)


def test_an_octave_is_beat_free_at_its_first_matching_partials():
    f, B, Bn = 440.0, 1e-3, 3e-3
    f0 = cri.target_f0(81, Bn, {69: (f, B)}, (69,))
    assert f0 * math.sqrt(1 + Bn) == pytest.approx(2 * f * math.sqrt(1 + 4 * B))


def test_two_partials_give_b():
    f = lambda k: k * 100 * math.sqrt(1 + 4e-4 * k * k)  # noqa: E731
    assert cri.b_from_two_partials(f(3), 3, f(7), 7) == pytest.approx(4e-4)


@pytest.mark.parametrize("m", [33, 45, 57, 69, 81])
def test_mat_measures_a_clean_tone(m):
    B = float(synth.true_B_curve([m])[0])
    y, _ = synth.synth_note(m, 0.0, B, noise_dbfs=-90.0)
    mag, df = cri.spectrum(y[SR // 4:], SR, CFG)
    f0, got, n = cri.mat(mag, df, 440 * 2 ** ((m - 69) / 12), 1e-3, CFG)
    assert got == pytest.approx(B, rel=0.03) and abs(1200 * math.log2(f0 / (440 * 2 ** ((m - 69) / 12)))) < 0.3 and n >= 4


@pytest.fixture(scope="module")
def notes(tmp_path_factory):
    d = tmp_path_factory.mktemp("cri")
    paths = {}
    for m in (53, 57, 62, 69, 72, 81):
        B = float(synth.true_B_curve([m])[0])
        off = -40.0 if m == 69 else 0.0                    # A4 recorded 40 cents flat
        y, _ = synth.synth_note(m, off, B, noise_dbfs=-90.0)
        p = d / f"note_{m:03d}.wav"
        sf.write(p, y, SR)
        paths[m] = str(p)
    return paths


def test_curve_does_not_follow_the_recorded_mistuning_and_an_unconnected_key_gets_no_value(notes):
    res, per = AnalysisEngine().optimize_tuning_from_paths_cri(notes, f0_cents={69: -40.0})
    assert res.deviations[69] == 0.0
    assert abs(1200 * math.log2(per[69]["f0_mat"] / 440) + 40) < 0.5                   # measured where it was recorded
    B = {m: p["B_mat"] for m, p in per.items()}
    assert res.deviations[81] == pytest.approx(600 * math.log2((1 + 4 * B[69]) / (1 + B[81])), abs=1e-6)
    assert 72 not in res.deviations and res.notes[72] == [{"code": "no_reference_key"}]              # C5 needs C4; left out, not set to ET


def test_failed_note_uses_the_stored_b_or_is_left_out(notes, tmp_path):
    silent = tmp_path / "silent.wav"
    sf.write(silent, np.zeros(SR * 2), SR)
    p = {**notes, 57: str(silent)}
    cents = {69: -40.0}
    res, per = AnalysisEngine().optimize_tuning_from_paths_cri(p, f0_cents=cents)
    assert per[57]["f0_mat"] is None and 57 not in res.deviations and 57 in res.excluded
    res, per = AnalysisEngine().optimize_tuning_from_paths_cri(p, b_values={57: 3e-4}, f0_cents=cents)
    assert 57 in res.filled and res.deviations[57] < 0 and res.notes[57][-1] == {"code": "stored_b_used"}


def test_doubtful_notes_are_left_out_and_a4_is_needed(notes):
    eng = AnalysisEngine()
    res, _ = eng.optimize_tuning_from_paths_cri(notes, doubtful={81: "noisy"}, f0_cents={69: -40.0})
    assert 81 not in res.deviations and 81 in res.excluded
    with pytest.raises(ValueError, match="A4"):
        eng.optimize_tuning_from_paths_cri({m: w for m, w in notes.items() if m != 69})


def test_a_key_whose_intervals_disagree_gets_no_value_and_is_not_passed_on(monkeypatch):
    """CRI-05, ours.  MAT is replaced by chosen values: A4's large B makes F3-A3-A4 ask for different D4s."""
    B = {m: 3e-4 for m in (53, 57, 63)} | {69: 2e-2, 62: 7e-4, 58: 4e-4}
    seeds = {}

    def mat(mag, df, f0_init, B_init, cfg):
        seeds[mag] = B_init
        return f0_init, B[mag], 5

    monkeypatch.setattr(cri, "spectrum", lambda m, sr, cfg: (m, 1.0))      # the "recording" of a note is its number
    monkeypatch.setattr(cri, "mat", mat)

    def tune(**change):
        s = Settings()
        cfg = replace(s.cri_intervals, **change)
        return cri.tune(lambda m: (m, SR), list(B), {}, {}, set(), cfg, s.measurement, s.tuning)

    dev, per_note, _, notes = tune()
    assert 62 not in dev and notes[62][0]["code"] == "intervals_disagree" and notes[62][0]["cents"] > 40
    assert per_note[62]["B_mat"] == 7e-4 and seeds[63] == B[58]            # measured, but its stiffness starts no other key
    assert {53, 57} <= set(dev)                                            # one interval each: nothing to contradict
    assert {58, 63} <= set(dev) and set(notes) == {62}                     # they use their other reference keys
    tuned = {m: (440 * 2 ** ((m - 69) / 12) * 2 ** (dev[m] / 1200), B[m]) for m in dev}
    f0 = cri.target_f0(58, B[58], tuned, (53,))                            # A#3 without D4
    assert dev[58] == pytest.approx(1200 * math.log2(f0 / (440 * 2 ** (-11 / 12))))

    dev, _, _, notes = tune(max_interval_spread_cents=1000.0)              # within the limit: a value as published
    assert 62 in dev and not notes and seeds[63] == B[62]
