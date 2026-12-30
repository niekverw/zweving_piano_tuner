"""Per-stage caching of the benchmark and the calibrate command (tiny synthetic notes, no data/samples needed)."""
import json
from pathlib import Path

import numpy as np
import pytest
import soundfile as sf

from engine.core import AnalysisEngine
from engine.settings import Settings
from evaluation import calibrate, report, run

SR = 44100
pytestmark = pytest.mark.xdist_group("cache")             # one worker, so that `measured` is shared


def _tone(midi, B=4e-4, dur=2.5):                 # just longer than the 2-s analysis window
    f0 = 440.0 * 2 ** ((midi - 69) / 12)
    t = np.arange(int(dur * SR)) / SR
    y = np.zeros_like(t)
    for n in range(1, 31):
        fn = n * f0 * np.sqrt(1 + B * n * n)
        if fn > SR / 2 * 0.9:
            break
        y += (1.0 / n) * np.exp(-t * (1.0 + 0.3 * n)) * np.sin(2 * np.pi * fn * t)
    y = y / np.max(np.abs(y)) * 0.5 + np.random.default_rng(midi).normal(0, 1e-4, y.shape)
    return np.concatenate([np.zeros(int(0.3 * SR)), y])


def _make_set(folder: Path, midis):
    folder.mkdir(parents=True, exist_ok=True)
    for m in midis:
        sf.write(str(folder / f"note_{m:03d}.wav"), _tone(m), SR, subtype="PCM_16")
    return {"wavs": {m: str(folder / f"note_{m:03d}.wav") for m in midis}, "kind": "session", "dir": folder}


@pytest.fixture(scope="module")
def tiny_sets(tmp_path_factory):
    root = tmp_path_factory.mktemp("tiny")
    return {"tiny": _make_set(root / "tiny", [60, 61, 72]), "tiny_h": _make_set(root / "tiny_h", [60, 61, 73])}


@pytest.fixture
def raw(tmp_path, monkeypatch):
    monkeypatch.setattr(run, "RAW", tmp_path / "raw")
    monkeypatch.setattr(report, "RAW", tmp_path / "raw")
    return tmp_path / "raw"


@pytest.fixture(scope="module")
def measured():
    """What analyze_note said, by WAV content, note and settings: these tests are about when the engine is ASKED to
    measure, so the same question is answered once for all of them."""
    return {}


@pytest.fixture
def calls(monkeypatch, measured):
    """Counts the engine calls that MEASURE (analyze_note) and the CRI tuning calls."""
    c = {"measure": 0, "cri": 0}
    orig_a, orig_c = AnalysisEngine.analyze_note, AnalysisEngine.optimize_tuning_from_paths_cri

    def a(self, wav_path, midi, settings=None):
        c["measure"] += 1
        key = (Path(wav_path).read_bytes(), midi, (settings or self.settings).hash())
        if key not in measured:
            measured[key] = orig_a(self, wav_path, midi, settings=settings)
        return measured[key]

    def cri(self, *args, **kw):
        c["cri"] += 1
        return orig_c(self, *args, **kw)
    monkeypatch.setattr(AnalysisEngine, "analyze_note", a)
    monkeypatch.setattr(AnalysisEngine, "optimize_tuning_from_paths_cri", cri)
    return c


def test_tuning_only_change_makes_zero_measurement_calls(tiny_sets, raw, calls):
    ds = {"tiny": tiny_sets["tiny"]}
    base = Settings()
    run.compute(1, None, (0, 1), settings=base, ds=ds)
    assert calls["measure"] == 3 and calls["cri"] == 1
    run.compute(1, None, (0, 1), settings=base, ds=ds)                       # everything cached
    assert calls == {"measure": 3, "cri": 1}

    tuned = base.with_overrides({"railsback.anchor_midi": 60})      # A tuning-only change (zero point of the curve)
    run.compute(1, None, (0, 1), settings=tuned, ds=ds)
    assert calls["measure"] == 3, "a tuning-only change must not measure anything"
    assert calls["cri"] == 1, "CRI settings did not change, so CRI is not recomputed either"
    assert run.raw_dir(tuned) == run.raw_dir(base)
    assert run.tuning_dir(tuned, "cri") == run.tuning_dir(base, "cri")
    rb_base = json.loads((run.tuning_dir(base, "railsback_best") / "tuning_tiny_railsback_best.json").read_text())
    rb_new = json.loads((run.tuning_dir(tuned, "railsback_best") / "tuning_tiny_railsback_best.json").read_text())
    assert rb_base["cache_key"] != rb_new["cache_key"] and rb_base["deviations"] != rb_new["deviations"]

    run.compute(1, None, (0, 1), settings=base.with_overrides({"cri_intervals.mat_n_fft": 32768}), ds=ds)
    assert calls["measure"] == 3 and calls["cri"] == 2                        # only CRI ran again

    run.compute(1, None, (0, 1), settings=base.with_overrides({"measurement.analysis_window_s": 1.5}), ds=ds)
    assert calls["measure"] == 6                                              # a measurement setting measures again


def test_changed_wav_content_is_measured_again(tiny_sets, raw, calls, tmp_path):
    folder = tmp_path / "w"
    ds = {"w": _make_set(folder, [60, 61])}
    run.compute(1, None, (0,), settings=Settings(), ds=ds)
    assert calls["measure"] == 2
    sf.write(str(folder / "note_061.wav"), _tone(61, B=1e-3), SR, subtype="PCM_16")      # same name, new content
    run.compute(1, None, (0,), settings=Settings(), ds={"w": {**ds["w"], "wavs": ds["w"]["wavs"]}})
    assert calls["measure"] == 3                                              # only the changed note


# ------------------------------------------------------------------ calibrate
def metrics(**kw):
    return {"metrics": kw, "failures": []}


CFG = {"noise": {"_rate": 0.02, "_c": 0.25, "default": 0.05}}


def test_noise_threshold_and_verdicts():
    base = {"a": metrics(x_rate=0.10, y_c=1.0, z_c=1.0)}
    prof = {"a": {"metrics": {"x_rate": 0.11, "y_c": 0.5, "z_c": 1.5}, "failures": [{"midi": 60, "kind": "no_B", "detail": "d"}]}}
    c = calibrate.compare(base, prof, CFG)["a"]
    v = {r["metric"]: r["verdict"] for r in c["metrics"]}
    assert v == {"x_rate": "same", "y_c": "better", "z_c": "worse"}           # +0.01 rate is inside the 0.02 noise
    assert c["new_failures"] == [{"midi": 60, "kind": "no_B", "detail": "d"}] and c["fixed_failures"] == []


def test_warning_when_calibration_improves_and_holdout_gets_worse():
    base = {"c": metrics(a_c=1.0, b_c=1.0), "h": metrics(a_c=1.0, b_c=1.0)}
    prof = {"c": metrics(a_c=0.1, b_c=0.1), "h": metrics(a_c=2.0, b_c=2.0)}
    comp = calibrate.compare(base, prof, CFG)
    groups = {"c": "calibration", "h": "holdout"}
    s = calibrate.group_summary(comp, groups)
    assert s["calibration"]["net"] == 2 and s["holdout"]["net"] == -2
    assert any("helps calibration" in w and "hurts holdout" in w for w in calibrate.warnings_for(s))
    s2 = calibrate.group_summary(calibrate.compare(base, {"c": prof["c"], "h": base["h"]}, CFG), groups)
    assert not [w for w in calibrate.warnings_for(s2) if w.startswith("WARNING")]


def test_group_tags(tmp_path):
    cfg = calibrate.load_config()
    assert calibrate.group_of("synth_clean", cfg) == "calibration" and calibrate.group_of("iowa", cfg) == "holdout"
    assert calibrate.group_of("iowa_+25c", cfg) == "holdout" and calibrate.group_of("session_3_x", cfg) == "calibration"
    assert calibrate.group_of("unknown", {"default_group": "holdout"}) == "holdout"


def test_scorecard_and_sweep_end_to_end(tiny_sets, raw, calls, tmp_path, monkeypatch):
    profs = tmp_path / "profiles"
    profs.mkdir()
    (profs / "default.json").write_text("{}")
    (profs / "smooth.json").write_text(json.dumps({"overrides": {"railsback.anchor_midi": {"value": 60, "reason": "test"}}}))
    monkeypatch.setenv("PIANO_PROFILES_DIR", str(profs))
    cfg = tmp_path / "cfg.json"
    cfg.write_text(json.dumps({"default_group": "calibration", "sets": {"tiny_h": "holdout"}, "noise": {"_rate": 0.02, "_c": 0.25, "default": 0.05}}))
    monkeypatch.setattr(calibrate, "available_sets", lambda sessions, only=None: tiny_sets)
    out = tmp_path / "out"
    card = calibrate.run_calibration("smooth", "default", None, tmp_path / "no_sessions", out, 1, None, entropy=False, config_path=cfg)
    j = json.loads((out / "scorecard.json").read_text())
    assert j["groups"] == {"tiny": "calibration", "tiny_h": "holdout"}
    assert j["profile"]["name"] == "smooth" and j["baseline"]["settings_hash"] == Settings().hash()
    assert set(j["summary"]) == {"calibration", "holdout"} and "comparison" in j
    md = card.read_text()
    assert "## Calibration sets" in md and "## Holdout sets" in md and "railsback.anchor_midi" in md and "Per-note failures" in md
    assert calls["measure"] == 6                         # 3 + 3 notes, measured once for baseline AND profile together

    before = dict(calls)
    sw = calibrate.run_calibration("default", "default", None, tmp_path / "no_sessions", tmp_path / "sw", 1,
                                   "railsback.anchor_midi=60,72", entropy=False, config_path=cfg)
    assert calls["measure"] == before["measure"], "sweeping a tuning setting must not measure again"
    sj = json.loads((tmp_path / "sw" / "sweep_railsback_anchor_midi.json").read_text())
    assert [r["value"] for r in sj["rows"]] == [60, 72] and len({r["settings_hash"] for r in sj["rows"]}) == 2
    assert "| 60 |" in sw.read_text() and "| 72 |" in sw.read_text()
