"""Real notes (tests/data/iowa; note 37 is measured by the golden fixtures, evaluation/golden.py).  The bounds come from a measurement that uses neither the engine nor a B prior (own
peak picking and a free fit of f_n = n f0 sqrt(1 + B n^2); docs/deviations.md PIT-11), not from the engine's output."""
from pathlib import Path

import numpy as np
import pytest

from engine.core import AnalysisEngine
from engine.pitch import measure_pitch

DATA = Path(__file__).parent / "data" / "iowa"
E = AnalysisEngine()
cents = lambda a, b: 1200 * np.log2(a / b)


def pitch(midi):
    x, sr = E.load_audio(str(DATA / f"note_{midi:03d}.flac"))
    segment = E.extract_analysis_segment(x, sr, onset=E.detect_onset(x, sr))
    return measure_pitch(segment, sr, E.midi_to_et_freq(midi), settings=E.settings.measurement)


@pytest.mark.parametrize("midi,f0,f0_cents,B,B_rel", [       # midi, reference f0 Hz and +- cents, reference B and +- share
    # wound bass: it does not follow the stiff-string model exactly, so f0 depends on which partials are fitted (the
    # reference uses 1-30, the engine all it finds, here to 75: 2.4 cents apart)
    (33, 54.894, 3.0, 1.20e-4, 0.15),
    (60, 262.18, 1.0, 3.14e-4, 0.10),
    (76, 660.9, 2.5, 1.25e-3, 0.10),                       # the first treble key
    (88, 1322.9, 2.0, 3.72e-3, 0.15),                      # 5 partials; its strings differ by about 3 cents
])
def test_measured_note(midi, f0, f0_cents, B, B_rel):
    p = pitch(midi)
    assert p.status == "ok" and p.B_assumed is None
    assert p.B == pytest.approx(B, rel=B_rel)
    assert abs(cents(p.f0_hz, f0)) <= f0_cents


def test_assumed_b_is_near_the_trend_of_real_pianos():
    """F#7: only partials 1 and 2.  Partial 1 is at 3000.2 Hz; B is not measurable, the trend of the prior-free fits there
    is 1.25e-2 (per key, about x1.5 either way), which puts f0 between 2972 and 2988 Hz."""
    p = pitch(102)
    assert p.status == "ok" and p.B is None and p.f0_estimated
    assert abs(cents(p.f1_hz, 3000.2)) <= 1.0
    assert 3000.2 / np.sqrt(1 + 1.25e-2 * 1.5) <= p.f0_hz <= 3000.2 / np.sqrt(1 + 1.25e-2 / 1.5)


def test_top_note_with_one_partial_is_doubtful():
    r = E.analyze_note(str(DATA / "note_108.flac"), 108)
    assert r.suspect and r.B is None
    assert abs(cents(r.f1_hz, 4291.5)) <= 1.5
