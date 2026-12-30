"""Method modelled_b in the app: choice of B, doubtful notes, the account of every note, presets, the API path.
The method itself: test_zweving_curve.py."""
import io
import math

import pytest
import soundfile as sf

from engine.modelled_b import optimize_tuning_modelled_b
from engine.settings import DEFAULT_SETTINGS
from engine.zweving_curve import model_b, smooth_break_echoes, stretch_curve, zweving_curve
from evaluation.synth import SR, synth_note, true_B_curve
from .conftest import upload
from .test_zweving_curve import TRUE, synth_b

MS = DEFAULT_SETTINGS.measurement


def test_stretch_setting_changes_the_method_hash_only_for_this_method():
    o = DEFAULT_SETTINGS.with_overrides({"modelled_b.stretch": 1.3})
    assert o.method_hash("modelled_b") != DEFAULT_SETTINGS.method_hash("modelled_b")
    for same in ("railsback_best", "cri", "entropy"):
        assert o.method_hash(same) == DEFAULT_SETTINGS.method_hash(same)


def test_engine_entry_statuses():
    b = {m: v for m, v in synth_b(0.04, seed=5).items() if m <= 96}
    for m in (30, 31, 90):
        b[m] = None
    paths = {m: "x.wav" for m in b}
    res = optimize_tuning_modelled_b(paths, b, {}, {m: "high" for m in b}, DEFAULT_SETTINGS, doubtful={50: "bad"})
    assert res.excluded == [50] and 50 in res.deviations and res.notes[50] == [{"code": "doubtful_recording"}]
    assert set(res.info["model_only"]) == {30, 31, 90}
    assert 69 in res.used and res.deviations[69] == 0.0
    from engine.tuning_report import note_provenance
    prov = note_provenance(res, sorted(paths), {50: "bad"})
    assert prov[50]["status"] == "excluded" and prov[30]["status"] == "model_only" and prov[60]["status"] == "used"
    assert "model_B" in prov[60] and prov[60]["b_anomaly"] in (True, False)
    assert prov[30]["model_B"] > 0 and prov[50]["model_B"] > 0 and "B" not in prov[30]     # the model at every key, for the live meter
    off = DEFAULT_SETTINGS.with_overrides({"tuning.exclude_doubtful": False})
    assert optimize_tuning_modelled_b(paths, b, {}, {}, off, doubtful={50: "bad"}).excluded == []


@pytest.mark.parametrize("keys,said", [
    ([60], "at least 8 notes with a measured stiffness, and there is 1"),
    (range(69, 109), "at least 3 notes below middle C .* and there are none"),     # the bass branch had nothing to hold it: up to 5800 cents off
    ([48, 50, *range(69, 109)], "at least 3 notes below middle C .* and there are 2")])
def test_too_few_notes_is_an_error(keys, said):
    b = synth_b(0.04, seed=5, keys=keys)
    with pytest.raises(ValueError, match=said):
        optimize_tuning_modelled_b({m: "x" for m in range(21, 109)}, b, {}, {}, DEFAULT_SETTINGS)


def test_no_value_far_below_the_lowest_usable_note():
    """MB-11: a doubtful bass gets no invented curve."""
    b = synth_b(0.04, seed=5)
    res = optimize_tuning_modelled_b({m: "x" for m in b}, b, {}, {}, DEFAULT_SETTINGS, doubtful={m: "bad" for m in range(21, 50)})
    assert min(res.deviations) == 47 and set(res.deviations) == set(range(47, 109))
    from engine.tuning_report import note_provenance
    prov = note_provenance(res, sorted(b), {m: "bad" for m in range(21, 50)})
    assert prov[46]["status"] == "not_measured" and [r["code"] for r in prov[46]["reasons"]] == ["doubtful_recording", "below_stiffness"]
    assert prov[47]["status"] == "excluded" and prov[47]["has_deviation"]


def test_keys_without_a_recording_get_the_line_and_change_nothing():
    """MB-13: from twelve recordings a value for every key of the piano, except far below the lowest usable one."""
    from engine.tuning_report import note_provenance
    marked = [m for m in range(24, 90) if m % 12 in (0, 5)]
    b, paths = synth_b(0.04, seed=5, keys=marked), {m: "x" for m in marked}
    bad = {24: "bad"}
    alone = optimize_tuning_modelled_b(paths, b, {}, {}, DEFAULT_SETTINGS, doubtful=bad)
    whole = optimize_tuning_modelled_b(paths, b, {}, {}, DEFAULT_SETTINGS, doubtful=bad, keys=range(21, 109))
    assert set(whole.deviations) == set(range(26, 109))                       # F1 (29) is the lowest usable one
    assert {m: whole.deviations[m] for m in alone.deviations} == alone.deviations
    assert whole.used == alone.used
    before, after = (note_provenance(r, {*marked, *r.notes}, bad) for r in (alone, whole))
    assert set(after) == set(range(21, 109)) and {m: after[m] for m in marked} == before
    assert after[50] == {"status": "model_only", "reasons": [{"code": "not_recorded"}], "has_deviation": True,
                         "model_B": whole.info["model_B"][50]}                # never a measured B
    assert after[22]["status"] == "not_measured" and [r["code"] for r in after[22]["reasons"]] == ["below_stiffness", "not_recorded"]


def test_api_path_stores_the_account(client, db):
    from app import worker
    from app.models import AnalysisResult, PianoSession, Recording, TuningRun
    from app.runs import reusable
    sess = PianoSession(name="t"); db.add(sess); db.commit()
    for m in range(40, 100):
        rec = Recording(session_id=sess.id, midi_note=m, wav_path=f"/nonexistent/{m}.wav", status="suspect" if m == 66 else "done")
        db.add(rec); db.commit()
        B = None if m % 10 == 3 else float(model_b(TRUE, m))
        db.add(AnalysisResult(recording_id=rec.id, B=B, B_joint=None, cents_deviation=0.0, algorithm_f0="partial_series_fit",
                              algorithm_B="pfd" if B else None, error_message="odd" if m == 66 else None))
    run = TuningRun(session_id=sess.id, algorithm="modelled_b", status="pending"); db.add(run); db.commit()
    worker.run_tuning_optimization(run.id, sess.id)
    db.expire_all()
    run = db.query(TuningRun).one()
    assert run.status == "done", run.error_message
    notes = run.per_note_analysis_json["_notes"]
    assert notes["66"]["status"] == "excluded" and notes["43"]["status"] == "model_only" and notes["60"]["status"] == "used"
    assert notes["103"] == {"status": "model_only", "reasons": [{"code": "not_recorded"}], "has_deviation": True, "model_B": notes["103"]["model_B"]}
    assert set(run.deviations_json) == {str(m) for m in range(37, 109)} and run.deviations_json["69"] == 0.0
    run.settings_json = DEFAULT_SETTINGS.to_dict(); db.commit()
    stored = lambda: client.get(f"/api/{sess.id}/analysis/tuning-runs").json()[0]              # noqa: E731
    assert stored()["out_of_date"] is False
    account = dict(notes); del account["103"]                   # as a curve from before MB-13, or of a piano with fewer keys
    run.per_note_analysis_json = {"_notes": account}; db.commit()
    assert stored()["out_of_date"] is True and not reusable(db, sess.id, run)
    assert client.post(f"/api/{sess.id}/analysis/tuning-run", json={"algorithm": "modelled_b"}).status_code in (200, 409)


def test_from_sound_to_the_stored_curve(client, session_id):
    """Recorded notes of known B give, through the API, the curve the engine gives for those B.  Eight short notes: the
    fewest the method takes."""
    B = {m: float(true_B_curve(m, scatter=0.0)[0]) for m in (24, 36, 48, 60, 72, 77, 84, 89)}
    for m, b in B.items():
        wav = io.BytesIO()
        sf.write(wav, synth_note(m, 0.0, b, duration_s=1.5)[0], SR, format="WAV", subtype="PCM_16")
        upload(client, session_id, m, wav.getvalue())
    run = client.post(f"/api/{session_id}/analysis/tuning-run", json={"algorithm": "modelled_b"}).json()
    stored = client.get(f"/api/{session_id}/analysis/tuning-runs/{run['id']}").json()["deviations_json"]
    assert stored == pytest.approx({str(m): cents for m, cents in zweving_curve(B).cents.items()}, abs=0.3)


# ---- BV-01: one plausibility band for B in every tuning method
def test_band_is_register_aware():
    from engine.settings import b_plausible
    ms, ts = MS, DEFAULT_SETTINGS.tuning
    assert not b_plausible(1.3e-8, 89, ms, ts) and not b_plausible(3.7e-7, 94, ms, ts)      # the CP70 NMF values
    assert not b_plausible(1e-5, 90, ms, ts) and b_plausible(1e-4, 21, ms, ts)               # plausible low in the bass, not in the treble
    assert b_plausible(1.9e-3, 28, ms, ts)                                                   # CP70 E1: above the plain-string trend, accepted
    assert not b_plausible(6e-2, 100, ms, ts) and not b_plausible(None, 60, ms, ts)
    off = DEFAULT_SETTINGS.with_overrides({"tuning.b_low_factor": 1e30, "tuning.b_min_abs": 0.0}).tuning
    assert b_plausible(1e-5, 90, ms, off)                                                    # settings control it


@pytest.mark.parametrize("source", ["pfd", "nmf"])
def test_tiny_b_is_rejected_for_each_source(source):
    from engine.core import AnalysisEngine
    good = {m: float(model_b(TRUE, m)) for m in range(40, 100)}
    paths = {m: "x" for m in good}
    pfd, nmf = dict(good), {}
    if source == "nmf":
        pfd[89], nmf[89] = None, 1.3e-8
    else:
        pfd[89] = 1.3e-8
    for alg in ("railsback_best", "railsback_pfd" if source == "pfd" else "railsback_nmf"):
        a = {"railsback_best": (pfd, nmf), "railsback_pfd": (pfd, nmf), "railsback_nmf": (pfd, {**good, 89: 1.3e-8} if source == "nmf" else nmf)}[alg]
        r = AnalysisEngine().optimize_tuning_from_paths_railsback(paths, alg, a[0], a[1])
        assert 89 not in r.used and 89 in r.filled and 89 in r.info["rejected_b"] and "own_b_implausible" in [x["code"] for x in r.notes[89]]
    m = optimize_tuning_modelled_b(paths, pfd, nmf, {k: "high" for k in good}, DEFAULT_SETTINGS)
    assert 89 in m.info["model_only"] and 89 not in m.used and [x["code"] for x in m.notes[89]] == ["own_b_implausible"]
    assert 89 not in {k for k, v in m.info["per_note"].items()}


def test_stretch_presets_mild_normal_wide():
    from engine.profiles import load_profile, list_profile_names
    kinds = {n: load_profile(n).kind for n in list_profile_names()}
    assert {n for n, k in kinds.items() if k == "stretch"} == {"default", "mild", "wide", "even", "mild_even", "wide_even"}
    for name, of in (("even", "default"), ("mild_even", "mild"), ("wide_even", "wide")):       # an even variant differs in one setting only
        p, base_p = load_profile(name), load_profile(of)
        assert p.variant_of == of and base_p.variant_of is None
        assert p.settings == base_p.settings.with_overrides({"modelled_b.break_echo_smoothing": 1.0})
    base = load_profile("default").settings
    mild, wide = load_profile("mild").settings, load_profile("wide").settings
    for other in ("railsback_best", "cri", "entropy_ept"):                 # presets touch only modelled_b
        assert mild.method_hash(other) == wide.method_hash(other) == base.method_hash(other)
    for params in (TRUE, dict(TRUE, cb=TRUE["cb"] + 1.5), dict(TRUE, break_midi=53, delta=0.75)):          # also very stiff bass strings, and a break
        for even in (0.0, 1.0):
            B = lambda m: float(model_b(params, m))        # noqa: E731, B023
            dm, dn, dw = (smooth_break_echoes(stretch_curve(B, p.modelled_b), params.get("break_midi"), even) for p in (mild, base, wide))
            assert all(dm[m] > dn[m] > dw[m] for m in range(21, 57))       # bass: every key lower with more stretch
            assert dm[108] < dn[108] < dw[108]                             # treble: mild < normal < wide


