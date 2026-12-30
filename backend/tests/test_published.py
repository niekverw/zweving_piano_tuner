"""evaluation/published.py: the published values and the table made from them (the recordings aren't here)."""
import wave

import numpy as np
import pytest

from evaluation.published import published, rwc_notes, summary, takes


def test_the_file_holds_every_published_key_once():
    rows = published()
    count = lambda text: sum(r["instrument"].startswith(text) for r in rows)                       # noqa: E731
    assert (count("RWC"), count("Steinway B (Iowa), PFD"), count("Steinway B (Iowa), MAT")) == (3 * 88, 35, 16)
    assert len({(r["instrument"], r["file"], r["midi"]) for r in rows}) == len(rows)
    assert all(1e-5 < r["B"] < 0.05 and r["B_error_percent"] >= 1 for r in rows)


def test_missing_recordings_are_named(tmp_path):
    jobs, missing = takes(published(), None, tmp_path)
    assert jobs == {} and len(missing) == 3 + 35 + 8 and "012PFNOM.WAV" in missing                # 8 of the 16 MAT files are among the 35


def test_an_rwc_file_is_cut_at_its_silences(tmp_path):
    sr, note, gap = 1000, np.full(200, 1000, "<i2"), np.zeros(60, "<i2")
    with wave.open(str(tmp_path / "x.wav"), "wb") as w:
        w.setnchannels(1), w.setsampwidth(2), w.setframerate(sr)
        w.writeframes(b"".join(np.concatenate([note + i, gap]).tobytes() for i in range(88)))
    _, notes = rwc_notes(tmp_path / "x.wav")
    assert sorted(notes) == list(range(21, 109)) and len(notes[108]) == 200 and notes[108][0] * 32768 == pytest.approx(1087)


def test_summary_leaves_out_doubtful_keys_and_counts_keys_without_b():
    p = lambda key, cents=1.0: {"key": key, "B": 1e-4, "B_error_percent": 2.0, "cents_first_partial": cents}      # noqa: E731
    o = lambda B, doubtful=False: {"B": B, "cents": None if B is None else 1.5, "doubtful": doubtful}             # noqa: E731
    s = summary([(p("A0"), o(1.02e-4)), (p("B0", None), o(0.9e-4)), (p("C1"), o(None)), (p("D1"), o(5e-4, True))])
    assert (s["keys"], s["doubtful"], s["without_b"]) == (4, 1, 1)
    assert s["B_typical"] == pytest.approx(6) and s["B_largest"] == (pytest.approx(-10), "B0") and s["cents_largest"] == (0.5, "A0")
