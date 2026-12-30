"""Settings, profiles, hashes and provenance."""
import json
import re
from pathlib import Path

import pytest

from engine import quality
from engine.core import AnalysisEngine
from engine.profiles import load_profile, parse_profile, list_profile_names, profiles_dir
from engine.railsback import railsback_solve, octave_delta_cents
from app.provenance import run_status
from engine.methods import METHODS as ALGORITHMS
from engine.settings import Settings, SettingsError, engine_version
from .conftest import make_piano_tone, upload
from .test_api import fake_analysis


# ------------------------------------------------------------------ profiles
def test_default_profile_is_empty_and_means_defaults():
    assert json.loads((profiles_dir() / "default.json").read_text()).get("overrides") == {}
    p = load_profile("default")
    assert p.overrides == () and p.settings == Settings()


def test_example_profile_loads_and_is_marked_as_example():
    p = load_profile("example_high_bass_B")
    assert p.example is True and "not a recommendation" in p.description
    assert {k for k, _, _ in p.overrides} == {"measurement.fit_b_max_residual_cents", "railsback.w_smooth"}
    assert all(reason for _, _, reason in p.overrides)
    assert p.settings.railsback.w_smooth == 0.02 and p.settings.hash() != Settings().hash()
    assert {"default", "example_high_bass_B"} <= set(list_profile_names())


def ov(key, value, reason="because"):
    return {"overrides": {key: {"value": value, "reason": reason}}}


@pytest.mark.parametrize("data, text", [
    ({"surprise": 1}, "unknown key"),
    (ov("nothing.w_smooth", 1.0), "unknown settings group"),
    (ov("railsback.not_a_setting", 1.0), "unknown setting"),
    (ov("railsback.w_smooth", "high"), "expected a number"),
    (ov("railsback.w_smooth", True), "expected a number"),
    (ov("measurement.partials_max", 30.5), "expected an integer"),
    (ov("measurement.pitch_search_cents", [1.0]), "expected 2 values"),
    (ov("railsback.octave_pairs", [[0, 2]]), "expected 3 values"),
    (ov("railsback.w_smooth", 0.1, reason=""), "non-empty reason"),
    ({"overrides": {"railsback.w_smooth": {"value": 0.1}}}, "reason"),
    ({"overrides": {"railsback.w_smooth": 0.1}}, "reason"),
    ({"overrides": []}, "must be an object"),
    ({"overrides": {"modelled_b.pair_anchors": {"preset": "widest", "reason": "t"}}}, "no such setting in a preset"),
    ({"overrides": {"railsback.w_smooth": {"preset": "wide", "reason": "t"}}}, "no such setting in a preset"),
])
def test_bad_profiles_are_rejected(data, text):
    with pytest.raises(SettingsError, match=text):
        parse_profile("t", data)


def test_profile_names_cannot_escape_the_folder():
    for bad in ("../default", "a/b", "", "x.json", "default\n"):
        with pytest.raises(SettingsError):
            load_profile(bad)
    with pytest.raises(SettingsError, match="unknown profile"):
        load_profile("does_not_exist")


def test_ints_are_stored_as_floats_and_lists_as_tuples():
    p = parse_profile("t", {"overrides": {**ov("railsback.w_smooth", 1)["overrides"],
                                          **ov("railsback.octave_pairs", [[0, 2, 1], [60, 4, 2]])["overrides"]}})
    assert p.settings.railsback.w_smooth == 1.0 and isinstance(p.settings.railsback.w_smooth, float)
    assert p.settings.railsback.octave_pairs == ((0, 2, 1), (60, 4, 2))
    assert p.settings.hash() == Settings().with_overrides({"railsback.w_smooth": 1.0, "railsback.octave_pairs": ((0, 2, 1), (60, 4, 2))}).hash()


# ------------------------------------------------------------------ hashes
def test_default_hash_is_stable():
    # If this fails a default CHANGED (or a field was added or removed). A change of the measurement hash or a method hash
    # makes stored results "out of date"; the full hash alone does not.
    s = Settings()
    assert (s.hash(), s.measurement_hash()) == ("e56ed9d5b8d8", "001d30d2308a")
    assert re.fullmatch(r"[0-9a-f]{12}", s.hash())
    assert Settings.from_dict(s.to_dict()).hash() == s.hash() and Settings().hash() == s.hash()


def test_method_hash_depends_only_on_its_groups():
    base = Settings()
    rb = base.with_overrides({"railsback.w_smooth": 0.05})
    assert rb.method_hash("railsback_best") != base.method_hash("railsback_best")
    for same in ("cri", "entropy", "entropy_ept"):
        assert rb.method_hash(same) == base.method_hash(same)
    assert rb.measurement_hash() == base.measurement_hash() and rb.hash() != base.hash()
    me = base.with_overrides({"measurement.onset_skip_ms": 100.0})
    assert me.measurement_hash() != base.measurement_hash()
    assert me.method_hash("cri") == base.method_hash("cri")
    sz = base.with_overrides({"szwajcowski2020.reference_level": 1e6})
    assert sz.method_hash("entropy_ept") == base.method_hash("entropy_ept") and sz.method_hash("entropy") != base.method_hash("entropy")


# ------------------------------------------------------------------ an override really changes a result
B = {m: 2e-4 * 1.05 ** (m - 21) for m in range(21, 109)}


def test_override_changes_railsback_curve():
    base = railsback_solve(B).deviations
    assert railsback_solve(B, settings=Settings().railsback).deviations == base
    other = railsback_solve(B, settings=Settings().with_overrides({"railsback.w_smooth": 0.5}).railsback).deviations
    assert max(abs(base[m] - other[m]) for m in B) > 1e-6


def test_override_octave_pair_changes_octave_equation():
    assert octave_delta_cents(1e-3, 2e-3) == 600.0 * __import__("math").log2((1 + 4e-3) / (1 + 2e-3))
    s = Settings().with_overrides({"railsback.octave_pairs": [[0, 2, 1], [72, 4, 2]]})
    low = railsback_solve(B, settings=s.railsback).deviations
    assert low != railsback_solve(B).deviations           # notes with lower note >= 72 use 4:2


def test_railsback_uses_the_engine_rule_for_valid_b():
    from engine.settings import b_is_valid
    assert [b_is_valid(x) for x in (None, 0.0, 1e-9, 2e-9, 0.3, 0.5, 0.9)] == [False, False, False, True, True, False, False]
    bad = {m: (0.7 if m % 2 else 2e-4) for m in range(40, 60)}
    r = railsback_solve(bad)                       # B >= 0.5 is no measurement: those notes get no octave equation
    assert r.used and all(m % 2 == 0 for m in r.used)
    assert set(railsback_solve({m: 1e-9 for m in range(40, 100)}).used) == set()


def test_treble_settings_reach_the_pitch_fit():
    from engine.pitch import b_prior
    s = Settings().with_overrides({"measurement.b_prior_midi60": 2 * 3.47e-4}).measurement
    assert b_prior(1760.0, s) == pytest.approx(2 * b_prior(1760.0))


def test_override_changes_quality_verdict():
    m = {"midi": 60, "pitch_ok": True, "n_partials": 3, "strongest_prominence_db": 30, "coverage": 0.9, "explained": 0.9,
         "cents": 0.0, "snr_db": 30.0, "level_dbfs": -20.0}
    assert not quality.summarize(quality.evaluate_quality(m))[0]
    strict = Settings().with_overrides({"quality.min_partials": 5}).quality
    assert quality.summarize(quality.evaluate_quality(m, strict))[0]


def test_override_changes_measurement():
    wav = Path(__import__("tempfile").mkdtemp()) / "n.wav"
    wav.write_bytes(make_piano_tone(duration=2.5))      # longer than the 2-s analysis window
    eng = AnalysisEngine()
    a = eng.analyze_note(str(wav), 60, settings=Settings())
    c = eng.analyze_note(str(wav), 60, settings=Settings().with_overrides({"measurement.analysis_window_s": 1.5}))
    assert a.duration_s == pytest.approx(2.0) and c.duration_s == pytest.approx(1.5)


# ------------------------------------------------------------------ provenance through the API
def test_analysis_result_records_provenance(client, session_id):
    from unittest import mock
    from app import worker
    with mock.patch.object(worker.engine, "analyze_note", return_value=fake_analysis()):
        upload(client, session_id, 60)
    r = client.get(f"/api/{session_id}/analysis").json()[0]
    assert r["settings_hash"] == Settings().measurement_hash() and r["profile"] == "default"
    assert r["engine_version"] == engine_version() and r["out_of_date"] is False


def test_tuning_run_records_provenance_and_profile(client, session_id):
    r = client.post(f"/api/{session_id}/analysis/tuning-run", json={"algorithm": "railsback_best"})
    assert r.status_code == 200, r.text
    run = client.get(f"/api/{session_id}/analysis/tuning-runs/{r.json()['id']}").json()
    assert run["profile"] == "default" and run["settings_hash"] == Settings().hash()
    assert run["settings_json"] == Settings().to_dict() and run["engine_version"] == engine_version()
    assert run["out_of_date"] is False
    ex = client.post(f"/api/{session_id}/analysis/tuning-run", json={"algorithm": "railsback_best", "profile": "example_high_bass_B"}).json()
    assert ex["profile"] == "example_high_bass_B" and ex["settings_hash"] == load_profile("example_high_bass_B").settings.hash()
    ex = client.get(f"/api/{session_id}/analysis/tuning-runs/{ex['id']}").json()
    assert ex["settings_json"]["railsback"]["w_smooth"] == 0.02
    bad = client.post(f"/api/{session_id}/analysis/tuning-run", json={"algorithm": "cri", "profile": "nope"})
    assert bad.status_code == 400 and "unknown profile" in bad.json()["detail"]
    assert client.post(f"/api/{session_id}/analysis/tuning-run", json={"algorithm": "cri", "profile": "../x"}).status_code == 400


def test_out_of_date_follows_the_current_default(client, session_id, tmp_path, monkeypatch):
    from unittest import mock
    from app import worker
    with mock.patch.object(worker.engine, "analyze_note", return_value=fake_analysis()):
        upload(client, session_id, 60)
    client.post(f"/api/{session_id}/analysis/tuning-run", json={"algorithm": "railsback_best"})
    client.post(f"/api/{session_id}/analysis/tuning-run", json={"algorithm": "cri"})
    # a new default: only a TUNING (railsback) setting changed
    (tmp_path / "default.json").write_text(json.dumps(ov("railsback.w_smooth", 0.02)))
    monkeypatch.setenv("PIANO_PROFILES_DIR", str(tmp_path))
    runs = {r["algorithm"]: r for r in client.get(f"/api/{session_id}/analysis/tuning-runs").json()}
    assert runs["railsback_best"]["out_of_date"] is True and runs["cri"]["out_of_date"] is False
    assert client.get(f"/api/{session_id}/analysis").json()[0]["out_of_date"] is False      # measurement unchanged
    # now a measurement setting changes too
    (tmp_path / "default.json").write_text(json.dumps(ov("measurement.onset_skip_ms", 100)))
    assert client.get(f"/api/{session_id}/analysis").json()[0]["out_of_date"] is True
    assert all(r["out_of_date"] for r in client.get(f"/api/{session_id}/analysis/tuning-runs").json())


def test_old_rows_without_provenance_are_unknown(client, session_id, db):
    from app.models import TuningRun, Recording, AnalysisResult
    db.add(TuningRun(session_id=session_id, algorithm="cri", status="done")); db.commit()
    rec = Recording(session_id=session_id, midi_note=60, status="done"); db.add(rec); db.flush()
    db.add(AnalysisResult(recording_id=rec.id, f0_hz=1.0)); db.commit()
    assert client.get(f"/api/{session_id}/analysis/tuning-runs").json()[0]["out_of_date"] is None
    a = client.get(f"/api/{session_id}/analysis").json()[0]
    assert a["out_of_date"] is None and a["settings_hash"] is None


def test_profiles_endpoint(client):
    r = client.get("/api/profiles").json()
    assert r["default_settings_hash"] == Settings().hash() and r["default_measurement_hash"] == Settings().measurement_hash()
    names = {p["name"]: p for p in r["profiles"]}
    assert names["default"]["overrides"] == [] and names["example_high_bass_B"]["example"] is True
    assert {o["key"] for o in names["example_high_bass_B"]["overrides"]} == {"measurement.fit_b_max_residual_cents", "railsback.w_smooth"}
    one = client.get("/api/profiles/example_high_bass_B").json()
    assert one["settings"]["railsback"]["w_smooth"] == 0.02
    assert client.get("/api/profiles/nope").status_code == 404


# ---- out_of_date of stored runs
def _run(settings_json, algorithm="railsback_best", profile=None):
    return type("R", (), {"settings_json": settings_json, "algorithm": algorithm, "profile": profile})()


def test_run_out_of_date_missing_field_is_default_unknown_key_is_out_of_date():
    from app.provenance import run_status

    def run_out_of_date(run):
        return run_status(run)[0]

    full = Settings().to_dict()
    assert run_out_of_date(_run(full)) is False
    # stored before a method was taken out: its settings are still there, and that changes nothing for the others
    assert run_out_of_date(_run(full | {"hinrichsen2012": {"seed": 42}})) is False
    old = {g: dict(v) for g, v in full.items() if g != "modelled_b"}
    del old["tuning"]["b_min_abs"]                       # a field (and a whole group) added later: today's default applies
    assert run_out_of_date(_run(old)) is False
    unknown = {g: dict(v) for g, v in full.items()}
    unknown["railsback"]["stall_min"] = 50000              # a removed field: the run used settings that no longer exist
    assert run_out_of_date(_run(unknown)) is True
    assert run_out_of_date(_run({"nonsense": {}})) is True
    assert run_out_of_date(_run({"tuning": {"b_min_abs": "x"}})) is True
    assert run_out_of_date(_run(None)) is None and run_out_of_date(_run({})) is None
    # a run from before the entropy methods were rewritten: out of date for those methods only
    before = {g: v for g, v in full.items() if g not in ("ept", "szwajcowski2020")} | {"entropy": {"seed": 42}, "entropy_ept": {}}
    assert [run_out_of_date(_run(before, a)) for a in ("entropy", "entropy_ept")] == [True] * 2
    assert run_out_of_date(_run(before)) is False and run_out_of_date(_run(before, "modelled_b")) is False
    old_cri = {g: v for g, v in full.items() if g != "cri_intervals"} | {"cri": {"freq_ceil_hz": 5000.0}}
    assert run_out_of_date(_run(old_cri, "cri")) is True and run_out_of_date(_run(old_cri, "entropy_ept")) is False
    changed = {g: dict(v) for g, v in full.items()}
    changed["railsback"]["w_smooth"] = 0.5
    assert run_out_of_date(_run(changed)) is True and run_out_of_date(_run(changed, "cri")) is False


def test_run_is_compared_with_its_own_profile_not_with_the_default():
    from app.provenance import run_status
    for name in ("default", "mild", "wide"):
        r = _run(load_profile(name).settings.to_dict(), "modelled_b", name)
        assert run_status(r) == (False, None), name
    # a mild run is NOT out of date although it differs from the default; a run that says "wide" but holds mild settings is
    mild = load_profile("mild").settings.to_dict()
    ood, why = run_status(_run(mild, "modelled_b", "wide"))
    assert ood is True and "'wide'" in why and "method" in why
    assert run_status(_run(mild, "modelled_b", None))[0] is True            # no profile name = default
    assert run_status(_run(mild, "railsback_best", "wide"))[0] is False     # presets change only modelled_b


def test_run_of_a_profile_that_is_gone_is_out_of_date_with_a_reason():
    from app.provenance import run_status
    ood, why = run_status(_run(Settings().to_dict(), "railsback_best", "deleted_profile"))
    assert ood is True and "deleted_profile" in why and "no longer exists" in why
    assert run_status(_run(None, "railsback_best", "deleted_profile")) == (None, None)


def test_measurement_change_in_the_profile_is_reported_with_its_reason(tmp_path, monkeypatch):
    import json as _json
    from app.provenance import run_status
    stored = Settings().to_dict()
    (tmp_path / "default.json").write_text(_json.dumps({"overrides": {"measurement.onset_skip_ms": {"value": 100, "reason": "t"}}}))
    monkeypatch.setenv("PIANO_PROFILES_DIR", str(tmp_path))
    ood, why = run_status(_run(stored, "railsback_best", "default"))
    assert ood is True and "measurement" in why


def test_api_returns_the_reason_for_a_stale_run(client, db, session_id):
    from app.models import TuningRun
    db.add(TuningRun(session_id=session_id, algorithm="modelled_b", status="done", profile="gone", settings_json=Settings().to_dict()))
    db.commit()
    runs = client.get(f"/api/{session_id}/analysis/tuning-runs").json()
    assert runs[0]["out_of_date"] is True and "no longer exists" in runs[0]["out_of_date_reason"]


def test_profile_description_shape():
    """A description keeps its "Label: text" shape that the frontend splits at the first colon."""
    from engine.profiles import load_profile
    for name, label in (("mild", "Mild"), ("default", "Normal"), ("wide", "Wide")):
        p = load_profile(name)
        assert p.description.startswith(label + ": ") and len(p.description) < 80


def test_the_cri_interval_rule_makes_only_stored_cri_runs_out_of_date():
    before = Settings().to_dict()
    old = before.pop("cri_intervals")
    old.pop("max_interval_spread_cents")
    before["cri_tuovinen2019"] = old
    assert [a for a in ALGORITHMS if run_status(_run(before, a))[0]] == ["cri"]
