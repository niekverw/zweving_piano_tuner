"""Recording quality checks: a PURE function from measurements to a list of named checks.

Each check is a dict {name, value, limit, passed, applicable, reason}; `reason` is a plain-English sentence
that is shown when the check fails.  A recording is "suspect" if any applicable check fails.

What replaced the old rules (app/worker.py::_is_suspect, kept only as a thin wrapper):
* old "FFT peak not near any harmonic of f0" is gone: it rejected bass notes whose 21st partial is the loudest
  peak (a normal piano spectrum) and accepted wrong keys that share a strong partial with the expected note.
* old "SNR < 3 dB" used the LAST 10% OF THE RECORDING as the noise when the onset was at the start, i.e. the
  decaying note's own tail; SNR is now only used when a real pre-onset noise reference exists, and the main
  noise evidence is the prominence of the partials above their local spectral floor.
* old "|cents| > 80" compared a pYIN value that was 10-cent quantised and often the ET pitch itself.

Thresholds were chosen on ONE piano (data/keys_sustain, a sampled piano) and evaluated on another (Iowa
Steinway) and on synthetic notes; see evaluation/quality_eval.py and docs/deviations.md.
"""
from __future__ import annotations

from statistics import median

# The thresholds live in engine/settings.py (QualitySettings); see evaluation/quality_eval.py for the evidence.
from .settings import QualitySettings

NOTE_NAMES = ("C", "C#", "D", "D#", "E", "F", "F#", "G", "G#", "A", "A#", "B")


def key_name(midi: int) -> str:
    return f"{NOTE_NAMES[midi % 12]}{midi // 12 - 1}"


def _check(name, value, limit, passed, reason, applicable=True):
    return {"name": name, "value": value, "limit": limit, "passed": bool(passed), "applicable": applicable,
            "reason": reason}


_PITCH_FAR = "The measured pitch is "                # how the reason of this check starts
_OCTAVE = "This sounds like "                        # and that of the octave check


def _pitch_far(cents: float | None, piano: float | None, q: QualitySettings) -> str | None:
    """Why this pitch may be another key's, or None.  `piano`: how far the piano as a whole is from A4 = 440 (Q-07), None
    when that isn't known.  On a piano that's off by less than half the limit, the note may not be far from
    the key itself either."""
    if cents is None:
        return None
    if cents < q.min_cents:
        return f"{_PITCH_FAR}{cents:+.0f} cents from this key. That's too far to measure it reliably."
    far_piano = piano is not None and abs(piano) >= q.max_abs_cents / 2
    if abs(cents - (piano or 0.0)) <= q.max_abs_cents and (far_piano or abs(cents) <= q.max_abs_cents):
        return None
    if not far_piano:
        return f"{_PITCH_FAR}{cents:+.0f} cents from this key. It may be the wrong key, or a string that's very far out of tune."
    return (f"{_PITCH_FAR}{cents:+.0f} cents from this key, but most of this piano was about {abs(piano):.0f} cents too "
            f"{'low' if piano < 0 else 'high'} when you recorded it. If you've tuned it since, this note may be fine: carry on, and "
            "record the other notes again too. If you haven't, it may be the wrong key.")


def piano_pitch(cents: list[float], settings: QualitySettings | None = None) -> float | None:
    """How far the whole piano is from A4 = 440, in cents: the median of its notes.  None with too few notes, or when they
    don't agree (several keys recorded as another)."""
    q = settings or QualitySettings()
    if len(cents) < q.piano_min_notes:
        return None
    middle = median(cents)
    agree = sum(abs(c - middle) <= q.max_abs_cents / 2 for c in cents)
    return middle if agree >= q.piano_min_share * len(cents) else None


def against_piano(notes: dict[int, tuple[float | None, str]], settings: QualitySettings | None = None) -> dict[int, str]:
    """{midi: (cents, reasons for doubt)} of all notes of a piano -> {midi: reasons}, with each pitch compared with that of the
    piano as a whole (Q-07).  The other reasons stay; a note that has one says nothing about the piano's pitch."""
    q = settings or QualitySettings()
    other = {m: why.partition(_PITCH_FAR)[0].strip() for m, (c, why) in notes.items()}
    good = [c for m, (c, _) in notes.items() if c is not None and not other[m]]
    piano = piano_pitch(good, q)
    out = {}
    for m, (c, _) in notes.items():
        far = None if other[m].startswith(_OCTAVE) else _pitch_far(c, piano, q)          # Q-04: that pitch is another note's
        if far and q.min_cents <= c < 0:
            if len(good) < q.piano_min_notes:
                far += (f" If the whole piano is too low, just carry on. After {q.piano_min_notes} clear recordings, the app compares "
                        "each note with the others.")
            elif piano is None:                          # part of the piano is at another pitch: tuned in between, perhaps
                far += " If you recorded it before you tuned the piano, record it again."
        out[m] = " ".join(x for x in (other[m], far) if x)
    return out


def evaluate_quality(m: dict, settings: QualitySettings | None = None) -> list[dict]:
    """m keys (all optional except midi): midi, pitch_ok (bool), n_partials, strongest_prominence_db (max prominence
    over the fitted partials), coverage, explained, cents (model f0 vs ET), pyin_diff_cents (how far pYIN is from what it should
    read, core.py::pyin_difference_cents; None if not voiced),
    octave_heard ("above", "below" or None: engine/pitch.py), snr_db (None if no pre-onset reference), level_dbfs."""
    q = settings or QualitySettings()
    out = []
    ok = bool(m.get("pitch_ok"))
    out.append(_check("pitch_measured", ok, True, ok,
                      "The app found no partials (overtones) that fit this key. It may have been another key, "
                      "too soft a note, or only noise."))
    if not ok:
        return out
    midi = m.get("midi", 60)
    # Q-04: the other figures describe the wrong note then, so this is all there is to say
    octave = m.get("octave_heard")
    other, where = (key_name(midi + 12), "higher") if octave == "above" else (key_name(midi - 12), "lower")
    out.append(_check("octave", octave, None, octave is None,
                      f"{_OCTAVE}{other}, an octave {where}. Play {key_name(midi)} alone and record it again."))
    if octave is not None:
        return out
    need = q.min_partials_treble if midi >= q.treble_from_midi else q.min_partials
    n = m.get("n_partials", 0)
    out.append(_check("partials_found", n, need, n >= need,
                      f"The app found only {n} partial{'' if n == 1 else 's'} (overtones), and needs at least {need} for a reliable pitch."))
    fp = m.get("strongest_prominence_db")
    out.append(_check("strongest_partial_prominence_db", fp, q.min_strongest_prominence_db,
                      fp is not None and fp >= q.min_strongest_prominence_db,
                      "No partial stands out clearly from the noise."))
    cov = m.get("coverage", 0.0)
    out.append(_check("series_coverage", cov, q.min_coverage, cov >= q.min_coverage,
                      f"The app found only {cov:.0%} of the lowest partials this key should have. It may be another key, or noise."))
    ex = m.get("explained", 0.0)
    out.append(_check("explained_energy", ex, q.min_explained, ex >= q.min_explained,
                      f"Only {ex:.0%} of the tones in this recording belong to this key. The rest are other "
                      "sounds, such as another key, speech or hum.", applicable=midi < q.treble_from_midi))
    d = m.get("pyin_diff_cents")
    out.append(_check("pitch_agreement_cents", d, q.max_pyin_disagreement_cents,
                      d is None or abs(d) <= q.max_pyin_disagreement_cents,
                      f"The pitch isn't certain: a second way of measuring it gives a different answer. Play {key_name(midi)} "
                      "alone, let it ring, and record it again.",
                      applicable=d is not None))
    s = m.get("snr_db")
    out.append(_check("pre_onset_snr_db", s, q.min_pre_onset_snr_db, s is None or s >= q.min_pre_onset_snr_db,
                      "The note isn't clearly louder than the room noise before it.", applicable=s is not None))
    lv = m.get("level_dbfs")
    out.append(_check("level_dbfs", lv, q.min_level_dbfs, lv is None or lv >= q.min_level_dbfs,
                      "The recording is almost silent.", applicable=lv is not None))
    c = m.get("cents")
    far = _pitch_far(c, None, q)                     # last, so that against_piano can take it off and judge again
    out.append(_check("pitch_within_range_cents", c, q.max_abs_cents, c is not None and not far,
                      far or "The pitch is near that of this key."))
    return out


def summarize(checks: list[dict]) -> tuple[bool, str]:
    """(suspect, joined reasons of failed applicable checks)."""
    bad = [c for c in checks if c["applicable"] and not c["passed"]]
    return bool(bad), " ".join(c["reason"] for c in bad)
