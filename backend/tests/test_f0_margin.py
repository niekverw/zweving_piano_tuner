"""PIT-09 in the API: f0 comes with its margin (f0_margin_cents = 2 sigma) and f0_estimated; unknown is null, never 0."""
import io

import numpy as np
import pytest
import soundfile as sf

from app.models import AnalysisResult
from engine.pitch import b_prior, f0_margin_cents, measure_pitch

from .conftest import make_piano_tone, upload
from .test_pitch_treble import ET, SR, make


def analysis(client, sid):
    r = client.get(f"/api/{sid}/analysis")
    assert r.status_code == 200
    return r.json()[0]


def wav(y) -> bytes:
    buf = io.BytesIO()
    sf.write(buf, np.concatenate([np.zeros(SR // 2), 0.5 * y / np.abs(y).max()]), SR, format="WAV", subtype="PCM_16")
    return buf.getvalue()


@pytest.mark.parametrize("sigma,margin", [(1.5, 3.0), (None, None), (0.0, None), (float("nan"), None), (float("inf"), None)])
def test_margin_is_two_sigma_and_unknown_is_none(sigma, margin):
    assert f0_margin_cents(sigma) == margin


def test_a_measured_note_has_a_margin_and_is_not_estimated(client, session_id, db):
    upload(client, session_id, 60, make_piano_tone())
    a = analysis(client, session_id)
    row = db.query(AnalysisResult).one()
    assert a["f0_estimated"] is False and row.f0_estimated is False
    assert row.f0_sigma_cents > 0
    assert a["f0_margin_cents"] == pytest.approx(2 * row.f0_sigma_cents)
    assert "assumed_B" not in a["algorithm_f0"]


def test_f0_resting_on_an_assumed_b_is_estimated_though_b_itself_is_measured(client, session_id):
    y, _ = make(93, 1.4 * b_prior(ET(93)), {1: 0, 2: -10, 3: -20, 4: -24}, {}, offset_cents=-3.0, partial_tau_s={3: 0.25, 4: 0.25}, dur=3.0)
    upload(client, session_id, 93, wav(y))
    a = analysis(client, session_id)
    assert a["f0_estimated"] is True and a["f0_margin_cents"] > 1.0
    assert "+assumed_B" in a["algorithm_f0"]                      # about f0
    assert a["B"] is not None and "_invalid+" not in a["algorithm_B"]     # about B: measured


def test_a_row_from_before_has_neither(client, session_id, db):
    upload(client, session_id, 60, make_piano_tone())
    db.query(AnalysisResult).update({"f0_sigma_cents": None, "f0_estimated": None})
    db.commit()
    a = analysis(client, session_id)
    assert a["f0_margin_cents"] is None and a["f0_estimated"] is None


def test_an_unmeasured_note_has_neither(client, session_id):
    upload(client, session_id, 60, wav(1e-9 * np.random.default_rng(0).standard_normal(SR)))
    a = analysis(client, session_id)
    assert a["f0_hz"] is None and a["f0_margin_cents"] is None and a["f0_estimated"] is None


@pytest.mark.parametrize("windows", [True, False])
def test_sigma_that_cannot_be_determined_is_none_not_zero(windows):
    """Below the treble two partials give an exact fit of f0 and B: no residual, so no standard error."""
    y, _ = make(60, 4e-4, {1: 0, 2: -6}, {}, noise_db=-300, dur=1.0)
    p = measure_pitch(y, SR, ET(60), windows=windows)
    assert p.status == "ok" and p.n_partials == 2, p.reason
    assert p.f0_sigma_cents is None
