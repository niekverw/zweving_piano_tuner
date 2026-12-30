import numpy as np
import pytest

from evaluation import datasets, iowa


def test_note_names_and_links():
    assert iowa.name_to_midi("A0") == 21 and iowa.name_to_midi("C8") == 108
    assert iowa.name_to_midi("Gb7") == 102 and iowa.name_to_midi("Bb0") == 22
    html = '<a href="sound files/MIS/Piano_Other/piano/Piano.ff.A0.aiff">x</a>' \
           '<a href="sound files/MIS/Piano_Other/piano/Piano.mf.Gb7.aiff">y</a>' \
           '<a href="sound files/MIS/Piano_Other/piano/Piano.ff.C4.aiff">z</a>'
    assert sorted(iowa.parse_links(html)) == [21, 60]           # only the requested layer is used
    html += '<a href="p/Piano.mf.B0.aiff">b</a>'
    assert iowa.note_links(html) == {22: ("ff", "sound files/MIS/Piano_Other/piano/Piano.ff.A0.aiff"),     # A0 itself: none
                                     23: ("mf", "p/Piano.mf.B0.aiff"),
                                     60: ("ff", "sound files/MIS/Piano_Other/piano/Piano.ff.C4.aiff")}


def test_onset_finder():
    sr = 44100
    rng = np.random.default_rng(0)
    x = 1e-4 * rng.standard_normal(sr * 3)
    t = np.arange(sr) / sr
    x[sr:2 * sr] += 0.3 * np.sin(2 * np.pi * 440 * t) * np.exp(-t)
    assert iowa.find_onset(x, sr) == pytest.approx(1.0, abs=0.01)


def test_shift_audio_accuracy():
    sr = 44100
    t = np.arange(2 * sr) / sr
    x = np.sin(2 * np.pi * 1000.0 * t)
    for c in (-25.0, 13.7, 25.0):
        y, ach = datasets.shift_audio(x, c)
        assert ach == pytest.approx(c, abs=2e-3)
        n = 1 << 19
        seg = y[2000: 2000 + 60000]
        s = np.abs(np.fft.rfft(seg * np.hanning(len(seg)), n))
        f = np.fft.rfftfreq(n, 1 / sr)[np.argmax(s)]
        assert 1200 * np.log2(f / 1000.0) == pytest.approx(ach, abs=0.15)
