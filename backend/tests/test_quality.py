import numpy as np
import pytest
import soundfile as sf

from engine import quality as Q
from engine.core import AnalysisEngine, pyin_difference_cents
from engine.settings import DEFAULT_SETTINGS
from evaluation import synth

eng = AnalysisEngine()
SR = 44100


def good(**over):
    m = dict(midi=45, pitch_ok=True, n_partials=20, strongest_prominence_db=80.0, coverage=0.9, explained=0.9, cents=-5.0,
             pyin_diff_cents=3.0, snr_db=30.0, level_dbfs=-30.0)
    m.update(over)
    return m


def test_good_note_passes_and_every_check_has_the_documented_fields():
    checks = Q.evaluate_quality(good())
    assert not Q.summarize(checks)[0]
    for c in checks:
        assert set(c) == {"name", "value", "limit", "passed", "applicable", "reason"}
        assert c["reason"]


@pytest.mark.parametrize("over,name", [
    (dict(pitch_ok=False), "pitch_measured"), (dict(n_partials=1), "partials_found"),
    (dict(strongest_prominence_db=5.0), "strongest_partial_prominence_db"), (dict(coverage=0.1), "series_coverage"),
    (dict(explained=0.2), "explained_energy"), (dict(cents=-120.0), "pitch_within_range_cents"),
    (dict(pyin_diff_cents=200.0, n_partials=12), "pitch_agreement_cents"), (dict(snr_db=1.0), "pre_onset_snr_db"),
    (dict(level_dbfs=-100.0), "level_dbfs"), (dict(octave_heard="below"), "octave")])
def test_each_check_fails_alone(over, name):
    checks = Q.evaluate_quality(good(**over))
    failed = [c["name"] for c in checks if c["applicable"] and not c["passed"]]
    assert name in failed
    suspect, reasons = Q.summarize(checks)
    assert suspect and reasons


LOW = {m: (-100.0 - (m % 5), "") for m in range(60, 72)}                # a piano about 100 cents too low


def test_each_pitch_is_compared_with_the_whole_piano():
    """Q-07: on a piano 100 cents too low 83 of 88 notes were doubted, and a wrong key that read 0 passed."""
    assert not any(Q.against_piano(LOW).values())
    wrong = Q.against_piano({**LOW, 65: (-1.0, "")})
    assert [m for m, w in wrong.items() if w] == [65] and "most of this piano was about 102 cents too low" in wrong[65]
    noisy = Q.against_piano({**LOW, 65: (-101.0, "No partial stands out clearly from the noise.")})
    assert [w for w in noisy.values() if w] == ["No partial stands out clearly from the noise."]      # other reasons stay
    assert Q.against_piano({**LOW, 65: (-145.0, "")})[65].endswith("too far to measure it reliably.")
    # an ordinary piano, 30 cents too low: a key recorded as its neighbour is doubted either way
    usual = {m: (-30.0, "") for m in range(60, 72)}
    assert [m for m, w in Q.against_piano({**usual, 62: (70.0, ""), 64: (-110.0, "")}).items() if w] == [62, 64]


def test_the_piano_has_no_pitch_of_its_own_before_enough_notes_agree():
    first = Q.against_piano(dict(list(LOW.items())[:5]))
    assert all("just carry on" in w for w in first.values())
    six = dict(list(LOW.items())[:6])
    assert not any(Q.against_piano({**six, 60: LOW[60][:1] + (first[60],)}).values())      # an earlier doubt is taken back
    half = {m: (c if m % 2 else 0.0, "") for m, (c, _) in LOW.items()}        # half of the keys recorded as the one above
    assert [m for m, w in Q.against_piano(half).items() if w] == [m for m in LOW if m % 2]
    assert all("before you tuned the piano" in w for w in Q.against_piano(half).values() if w)
    octave = "This sounds like C5, an octave higher. Play C4 alone and record it again."
    assert Q.against_piano({60: (-101.0, octave)}) == {60: octave}              # Q-04: nothing is added to it
    alone = Q.summarize(Q.evaluate_quality(good(cents=-120.0)))[1]            # a take that is only tried: nothing to compare with
    assert "wrong key" in alone and "carry on" not in alone


def test_pyin_is_compared_with_what_it_reads_on_a_stiff_string():
    """Q-03: pYIN follows the loudest partials, which lie above the multiples of f0.  Five low Miller notes with 23 to 29
    partials were doubted because it read up to 380 cents higher."""
    f0, n = 27.5, np.arange(1, 31)
    partials = n * f0 * np.sqrt(1 + 4e-4 * n ** 2)
    loud = np.exp(-((n - 12) / 3.0) ** 2)
    difference = lambda cents: abs(pyin_difference_cents(f0 * 2 ** (cents / 1200), f0, 27.5, partials, loud, DEFAULT_SETTINGS))   # noqa: E731
    stiff = 1200 * np.log2(np.sqrt(1 + 4e-4 * 12 ** 2))                      # where the 12th partial, the loudest, puts it
    assert stiff > 45 and difference(stiff) < 20
    assert difference(0) == 0                                                # f0 itself is always right
    assert difference(1200) > 600 and difference(-700) > 100                 # another pitch stays one


def test_loudest_peak_not_at_a_harmonic_of_f0_no_longer_rejects_a_bass_note():
    """Bass notes whose 21st partial is the loudest peak were rejected by the old FFT-peak rule.  The new checks never
    look at the loudest peak; a note with a clean partial series passes however loud a high partial is."""
    B = float(synth.true_B_curve([24])[0])
    y, _ = synth.synth_note(24, 0.0, B, noise_dbfs=-90.0, duration_s=2.5)
    import tempfile, os
    with tempfile.TemporaryDirectory() as d:
        p = os.path.join(d, "n.wav")
        sf.write(p, y, SR)
        a = eng.analyze_note(p, 24)
    assert not a.suspect, a.suspect_reasons


def _analyze(x, midi, tmp_path):
    p = tmp_path / "x.wav"
    sf.write(p, x, SR)
    return eng.analyze_note(str(p), midi)


def test_bad_signals_are_flagged(tmp_path):
    rng = np.random.default_rng(0)
    t = np.arange(3 * SR) / SR
    env = np.exp(-t / 0.8)
    cases = {
        "noise": rng.standard_normal(3 * SR) * env * 0.3,
        "hum": sum(a * np.sin(2 * np.pi * 60 * k * t) for k, a in ((1, .3), (2, .15), (3, .1))) * env,
        "sine": 0.4 * np.sin(2 * np.pi * 110 * t) * np.exp(-t / 2),
    }
    for name, x in cases.items():
        a = _analyze(x, 45, tmp_path)
        assert a.suspect, name


@pytest.mark.parametrize("off", [1, 19])
def test_wrong_key_synthetic_is_flagged(off, tmp_path):
    midi = 45
    B = float(synth.true_B_curve([midi + off])[0])
    y, _ = synth.synth_note(midi + off, 0.0, B, noise_dbfs=-90.0)
    a = _analyze(y, midi, tmp_path)
    assert a.suspect, (off, a.cents_deviation, a.suspect_reasons)


@pytest.mark.parametrize("midi,off,heard", [(81, -12, "This sounds like A4, an octave lower. Play A5 alone and record it again."),
                                            (57, 12, "This sounds like A4, an octave higher. Play A3 alone and record it again.")])
def test_the_note_an_octave_away_is_named(midi, off, heard, tmp_path):
    """PIT-16: a CP70 A4 recorded as A5 passed, because every other partial of the lower note fits the upper one's series."""
    y, _ = synth.synth_note(midi + off, 0.0, float(synth.true_B_curve([midi + off])[0]), noise_dbfs=-90.0)
    assert _analyze(y, midi, tmp_path).suspect_reasons == heard
