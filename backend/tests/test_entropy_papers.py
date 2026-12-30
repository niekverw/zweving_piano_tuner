"""Szwajcowski & Pilch (2020), as published, and what the entropy methods share."""
import math

import numpy as np
import pytest
import soundfile as sf

from engine import szwajcowski2020 as SP
from engine.entropy import a_weight_db, f1_offset_cents, log_bins
from engine.settings import Szwajcowski2020Settings

from .conftest import make_piano_tone

SC = Szwajcowski2020Settings()


@pytest.fixture(scope="module")
def octaves(tmp_path_factory):
    """Four A's with B = 1e-3: the first partial of each on equal temperament."""
    d = tmp_path_factory.mktemp("a")
    out = {}
    for m in (45, 57, 69, 81):
        p = d / f"{m}.wav"
        p.write_bytes(make_piano_tone(f0=440 * 2 ** ((m - 69) / 12) / math.sqrt(1.001), B=1e-3, duration=3.0))
        out[m] = str(p)
    return out


def test_a_weighting_is_the_standard_curve():
    assert float(a_weight_db(1000.0)) == pytest.approx(0.0, abs=0.1)
    assert float(a_weight_db(100.0)) == pytest.approx(-19.1, abs=0.2)


def test_bins_are_one_cent_and_the_note_is_moved_to_equal_temperament():
    power = np.zeros(44101)
    power[880] = 1.0                                                     # 440 Hz in a 2 s recording
    a, b = log_bins(power, 2.0, 0.0, 10.0, 12001), log_bins(power, 2.0, 25.0, 10.0, 12001)
    assert int(np.argmax(a)) == round(1200 * math.log2(44.0)) and int(np.argmax(a)) - int(np.argmax(b)) == 25


def test_table_1_counts_scientific_octaves():
    lim = lambda m: SP.limits_for_midi(m, SC)  # noqa: E731
    assert all(lim(m) == (0, 0) for m in range(60, 72))
    assert [lim(m) for m in (21, 24, 59, 72, 96, 108)] == [(-100, -20), (-60, -10), (-20, 10), (-10, 20), (10, 60), (10, 60)]


def test_szwajcowski_stretches_octaves_and_repeats_itself(octaves):
    B = dict.fromkeys(range(21, 109), 1e-3)
    one, info = SP.tune(octaves, dict.fromkeys(octaves, 0.0), B, 1, SC)
    two, _ = SP.tune(octaves, dict.fromkeys(octaves, 0.0), B, 100, SC)
    assert info["not_agreed"] == [] and one[69] == 0
    assert one[45] < one[57] <= 0 < one[81]                              # bass flat, treble sharp
    assert max(abs(one[m] - two[m]) for m in one) <= SC.agree_cents      # the paper's claim: repeatable
    assert all(a <= one[m] <= b for m in one for a, b in [SP.limits_for_midi(m, SC)])


def test_loudness_of_the_recordings_does_not_matter(octaves, tmp_path):
    soft = {}
    for m, p in octaves.items():
        y, sr = sf.read(p)
        sf.write(tmp_path / f"{m}.wav", y * 0.1, sr, subtype="DOUBLE")
        soft[m] = str(tmp_path / f"{m}.wav")
    B = dict.fromkeys(range(21, 109), 1e-3)
    assert SP.tune(octaves, dict.fromkeys(octaves, 0.0), B, 1, SC)[0] == SP.tune(soft, dict.fromkeys(octaves, 0.0), B, 1, SC)[0]
    assert SP.reference_for([0.11, 0.05, 0.3], SC) == pytest.approx(1e-12)             # the paper's own recordings: as printed


def test_szwajcowski_objective_is_the_normalised_entropy_of_the_level_sum():
    rng = np.random.default_rng(0)
    S = np.pad(rng.random((2, SC.n_bins)) * 1e-9, ((0, 0), (SC.pad_bins, SC.pad_bins)))
    aw = SP.padded_a_weight(SC)
    s = np.roll(S[0], -7) + np.roll(S[1], 12)
    with np.errstate(divide="ignore"):
        p = np.maximum(10 * np.log10(s / SC.reference_level) + aw, 0)
    p = p[p > 0] / p.sum()
    assert SP.objective(np.array([-7.2, 12.0]), S, aw, SC.reference_level) == pytest.approx(-(p * np.log(p)).sum() / math.log(S.shape[1]))


def test_top_notes_sit_on_the_second_partial_of_the_note_an_octave_lower(octaves, monkeypatch):
    monkeypatch.setattr(SP, "tune_pitch_class", lambda S, lim, reference, seed, cfg: (np.zeros(len(S)), 0.8, True, 3))
    B = dict.fromkeys(range(21, 109), 1e-3)
    w = {**octaves, 93: octaves[81], 105: octaves[81]}
    dev, info = SP.tune(w, dict.fromkeys(w, 0.0), B, 1, SC)
    assert info["from_partials"] == [105] and dev[105] == pytest.approx(600 * math.log2(1.004 / 1.001))


def test_first_partial_lies_above_the_fundamental():
    assert f1_offset_cents(1e-2) == pytest.approx(8.6, abs=0.1)
