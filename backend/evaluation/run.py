"""Benchmark CLI.

    cd backend
    venv/bin/python -m evaluation.run prepare            # (Part 3) make the +-25 cent shifted Iowa sets
    venv/bin/python -m evaluation.run compute [--jobs 4] # run engine on all datasets (resumable, cached JSON)
    venv/bin/python -m evaluation.run report             # metrics -> CSV/JSON/markdown (+PNG if matplotlib)
    venv/bin/python -m evaluation.run all

Engine outputs are cached under data/samples/results/raw/ ; delete a file to recompute it.
The engine is only *called* (never modified): AnalysisEngine.analyze_note and the optimize_tuning_* entry points,
exactly as app/worker.py uses them.

Caching, per stage (see raw_dir / tuning_dir):
  measurement  raw/m_<measurement hash>/note_*.json, analysis_*.json
               valid for one (WAV content hash, measurement-settings hash) and the current engine code
  tuning       raw/m_<measurement hash>/t_<method hash>/tuning_*.json
               valid for one (measurement cache key, method-settings hash) and the current engine code
Changing a tuning setting therefore changes only the t_<...> folder: nothing is measured again.
  --profile NAME   run with backend/profiles/NAME.json (default: default)
"""
from __future__ import annotations

import argparse
import json
import os
import sys
import time
import traceback
from concurrent.futures import ProcessPoolExecutor, as_completed
from pathlib import Path

os.environ.setdefault("OMP_NUM_THREADS", "1")
os.environ.setdefault("OPENBLAS_NUM_THREADS", "1")
os.environ.setdefault("MKL_NUM_THREADS", "1")
os.environ.setdefault("OPENBLAS_NUM_THREADS", "1")
os.environ.setdefault("NUMBA_NUM_THREADS", "1")

BACKEND = Path(__file__).resolve().parents[1]
if str(BACKEND) not in sys.path:
    sys.path.insert(0, str(BACKEND))

from engine.profiles import load_profile, default_settings  # noqa: E402
from engine.settings import Settings  # noqa: E402
from .paths import RESULTS  # noqa: E402
from . import datasets  # noqa: E402

RAW = RESULTS / "raw"
from engine.methods import ENTROPY_METHODS, result_file
# entropy seeds: 42 is the engine default; the seed is now a real argument (no monkeypatching)
ENTROPY_SEEDS = {"synth_clean": [42, 1, 2, 3], "iowa": [42, 1, 2]}


def _hash(files) -> str:
    import hashlib
    h = hashlib.sha256()
    for f in files:
        h.update(f.name.encode())
        h.update(f.read_bytes())
    return h.hexdigest()[:16]


def _digest(*parts: str) -> str:
    import hashlib
    return hashlib.sha256("|".join(parts).encode()).hexdigest()[:16]


_WAV_HASHES: dict = {}


def wav_hash(path) -> str:
    """sha256 of the WAV file's bytes (first 16 hex); remembered per (path, mtime, size) within a process."""
    import hashlib
    p = Path(path)
    st = p.stat()
    k = (str(p), st.st_mtime_ns, st.st_size)
    if k not in _WAV_HASHES:
        _WAV_HASHES[k] = hashlib.sha256(p.read_bytes()).hexdigest()[:16]
    return _WAV_HASHES[k]


_ENG = BACKEND / "engine"
# Per-stage CODE keys.  ANALYSIS depends only on the modules analyze_note imports; each tuning stage adds only its
# own module on top of the analysis key (core.py is part of the analysis key because analyze_note lives in it, so an
# edit of core.py invalidates everything; edits of railsback.py / cri.py / entropy.py invalidate only their stage).
# The SETTINGS are not part of these: they select the folder (raw_dir / tuning_dir) and the cache_key inside the file.
KEY_ANALYSIS = _hash([_ENG / f for f in ("core.py", "models.py", "pitch.py", "inharmonicity.py", "joint_inharmonicity.py",
                                         "quality.py")] + [BACKEND / "evaluation" / "synth.py"])
STAGE_FILES = {"analysis": [], "railsback": ["railsback.py", "b_select.py"], "modelled_b": ["modelled_b.py", "zweving_curve.py", "b_select.py"], "cri": ["cri.py"],
               "entropy": ["entropy.py", "ept.py", "szwajcowski2020.py", "b_select.py"]}      # b_select.py: the B every method but CRI uses
KEYS = {k: (KEY_ANALYSIS if not v else _hash([_ENG / f for f in v]) + KEY_ANALYSIS[:8]) for k, v in STAGE_FILES.items()}


def stage_of(p: Path) -> str:
    n = p.name
    if n.startswith("analysis_") or n.startswith("note_"):
        return "analysis"
    if "_railsback_" in n:
        return "railsback"
    if n.endswith("_modelled_b.json"):
        return "modelled_b"
    if n.endswith("_cri.json"):
        return "cri"
    return "entropy"


def raw_dir(settings: Settings) -> Path:
    """Folder of the measurement stage for these settings."""
    return RAW / f"m_{settings.measurement_hash()}"


def tuning_dir(settings: Settings, method: str) -> Path:
    """Folder of one tuning method's results for these settings (below the measurement folder)."""
    return raw_dir(settings) / f"t_{settings.method_hash(method)}"


def note_key(wav: str, settings: Settings) -> str:
    """Cache key of one measured note: WAV content + measurement settings."""
    return _digest(wav_hash(wav), settings.measurement_hash())


def set_key(wavs: dict, settings: Settings) -> str:
    """Cache key of a whole measured set (what tuning results are made from)."""
    return _digest(*[f"{m}:{note_key(w, settings)}" for m, w in sorted((int(k), v) for k, v in wavs.items())])


def tuning_key(wavs: dict, settings: Settings, method: str) -> str:
    """Cache key of a tuning result: the measurement key of the set + the method's settings hash."""
    return _digest(set_key(wavs, settings), settings.method_hash(method))


def _fresh(p: Path, key: str) -> bool:
    """Cached result exists, was produced by the current engine code AND for this cache key."""
    if not p.exists():
        return False
    try:
        d = json.loads(p.read_text())
        return d.get("code_version") == KEYS[stage_of(p)] and d.get("cache_key") == key
    except Exception:  # noqa: BLE001
        return False


def _jwrite(p: Path, obj, key: str) -> None:
    if isinstance(obj, dict):
        obj["code_version"] = KEYS[stage_of(p)]
        obj["cache_key"] = key
    p.parent.mkdir(parents=True, exist_ok=True)
    tmp = p.with_suffix(".tmp")
    tmp.write_text(json.dumps(obj))
    tmp.rename(p)


# ----------------------------------------------------------------------------- jobs (run in worker processes)
def _analyze_one(eng, m: int, w: str) -> dict:
    t0 = time.perf_counter()
    try:
        a = eng.analyze_note(w, m)
        return {"f0_hz": a.f0_hz, "f1_hz": a.f1_hz, "f0_hz_joint": a.f0_hz_joint, "B": a.B, "B_joint": a.B_joint,
                "B_fit": a.B_fit, "b_pfd_converged": bool(a.b_pfd_converged), "cents_deviation": a.cents_deviation,
                "f0_sigma_cents": a.f0_sigma_cents, "snr_db": a.snr_db, "voiced_ratio": a.pyin_voiced_ratio,
                "onset_s": a.onset_s, "suspect": a.suspect, "suspect_reasons": a.suspect_reasons,
                "pitch_reason": a.pitch.reason if a.pitch else "", "n_partials": a.pitch.n_partials if a.pitch else 0,
                "pfd_info": a.pfd_info, "seconds": time.perf_counter() - t0}
    except Exception as e:  # noqa: BLE001 -- a failure is a result
        return {"error": f"{type(e).__name__}: {e}", "seconds": time.perf_counter() - t0}


def job_note(name: str, m: int, w: str, settings: Settings) -> str:
    """One note of one dataset (cached per note, so a crash or an edit of a later stage loses nothing)."""
    from engine.core import AnalysisEngine
    pn = raw_dir(settings) / f"note_{name}_{m:03d}.json"
    key = note_key(w, settings)
    if not _fresh(pn, key):
        _jwrite(pn, _analyze_one(AnalysisEngine(settings), m, w), key)
    return f"note {name} {m}"


def _doubtful(ana: dict) -> dict[int, str]:
    """{midi: reasons} of the notes the quality checks flagged suspect (what the app calls a 'suspect' recording)."""
    return {int(m): (v.get("suspect_reasons") or "flagged suspect") for m, v in ana.items()
            if m not in ("code_version", "cache_key") and v.get("suspect")}


def job_analysis(name: str, wavs: dict[int, str], settings: Settings) -> str:
    """Per-note analysis, then CRI and the three Railsback variants (the way app/worker.py calls them)."""
    from engine.core import AnalysisEngine
    eng = AnalysisEngine(settings)
    rd = raw_dir(settings)
    skey = set_key(wavs, settings)
    pa = rd / f"analysis_{name}.json"
    if _fresh(pa, skey):
        ana = json.loads(pa.read_text())
    else:
        ana = {}
        for m, w in sorted(wavs.items()):
            pn = rd / f"note_{name}_{m:03d}.json"
            if _fresh(pn, note_key(w, settings)):
                d = json.loads(pn.read_text())
                d.pop("code_version", None)
                d.pop("cache_key", None)
                ana[str(m)] = d
            else:
                ana[str(m)] = _analyze_one(eng, m, w)
        _jwrite(pa, ana, skey)
    ana = {k: v for k, v in ana.items() if k not in ("code_version", "cache_key")}
    b_pfd = {int(m): v["B"] for m, v in ana.items() if "B" in v}
    b_nmf = {int(m): v["B_joint"] for m, v in ana.items() if "B_joint" in v}
    ana_seconds = sum(v.get("seconds", 0) for v in ana.values())
    doubtful = _doubtful(ana)
    wavs_i = {int(m): w for m, w in wavs.items()}
    p = tuning_dir(settings, "cri") / f"tuning_{name}_cri.json"
    if not _fresh(p, tuning_key(wavs, settings, "cri")):
        t0 = time.perf_counter()
        try:
            b_values = {m: (b_pfd.get(m) or b_nmf.get(m)) for m in set(b_pfd) | set(b_nmf)}
            b_values = {m: v for m, v in b_values.items() if v}
            res, per_note = eng.optimize_tuning_from_paths_cri(wavs_i, b_values=b_values, doubtful=doubtful, f0_cents={int(m): v.get("cents_deviation") for m, v in ana.items()})
            out = {"deviations": {str(k): v for k, v in res.deviations.items()}, "per_note": {str(k): v for k, v in per_note.items()},
                   "used": res.used, "filled": res.filled, "notes": {str(k): v for k, v in res.notes.items()}}
        except Exception:  # noqa: BLE001
            out = {"error": traceback.format_exc()}
        out["seconds"] = time.perf_counter() - t0
        _jwrite(p, out, tuning_key(wavs, settings, "cri"))
    for alg in ("railsback_pfd", "railsback_nmf", "railsback_best", "modelled_b"):
        p = tuning_dir(settings, alg) / f"tuning_{name}_{alg}.json"
        if _fresh(p, tuning_key(wavs, settings, alg)):
            continue
        t0 = time.perf_counter()
        try:
            if alg == "modelled_b":
                from engine.modelled_b import optimize_tuning_modelled_b
                # the cache holds no b_confidence: "low" = B came from a partial fit with fewer than 6 partials (PIT-04)
                hi_n = settings.measurement.fit_b_high_confidence_partials
                conf = {int(m): ("low" if (not v.get("b_pfd_converged") and (v.get("n_partials") or 0) < hi_n) else "high")
                        for m, v in ana.items() if v.get("B")}
                res = optimize_tuning_modelled_b(wavs_i, b_pfd, b_nmf, conf, settings, doubtful)
            else:
                res = eng.optimize_tuning_from_paths_railsback(wavs_i, alg, b_pfd, b_nmf, doubtful=doubtful)
            out = {"deviations": {str(k): v for k, v in res.deviations.items()}, "used": res.used, "filled": res.filled,
                   "excluded": res.excluded, "extrapolated": res.info.get("extrapolated", []),
                   "low_confidence": res.info.get("low_confidence", []),
                   "model_only": res.info.get("model_only", [])}
            if alg == "modelled_b":
                out["b_model"] = {k: res.info[k] for k in ("b_model", "b_scale_ln", "anomaly_threshold_ln", "break", "n_fit")}
                out["per_note"] = {str(k): v for k, v in res.info["per_note"].items()}
        except Exception:  # noqa: BLE001
            out = {"error": traceback.format_exc()}
        out["seconds"] = time.perf_counter() - t0
        out["analysis_seconds_needed"] = ana_seconds
        _jwrite(p, out, tuning_key(wavs, settings, alg))
    return f"analysis+cri+railsback {name}"


def job_entropy(name: str, wavs: dict[int, str], seed: int, method: str, settings: Settings) -> str:
    """Entropy variants through the real engine entry point; the seed is a real argument.  The measured f0
    deviations come from the cached analysis (same measurement the app stores)."""
    from engine.core import AnalysisEngine
    p = tuning_dir(settings, method) / result_file(name, method, seed)
    key = _digest(tuning_key(wavs, settings, method), f"seed{seed}")
    if _fresh(p, key):
        return f"cached {method} {name} {seed}"
    pa = raw_dir(settings) / f"analysis_{name}.json"
    cents, doubtful, b_values = None, None, None
    if _fresh(pa, set_key(wavs, settings)):
        a = json.loads(pa.read_text())
        from engine.b_select import select_b
        doubtful = _doubtful(a)
        notes_ = [m for m in a if m not in ("code_version", "cache_key")]
        b_values = select_b({int(m): a[m].get("B") for m in notes_}, {int(m): a[m].get("B_joint") for m in notes_},
                            sorted(int(m) for m in notes_), settings, "best", doubtful).values
        cents = {int(m): v.get("cents_deviation") for m, v in a.items()
                 if m not in ("code_version", "cache_key") and "error" not in v}
    t0 = time.perf_counter()
    try:
        res = AnalysisEngine(settings).optimize_tuning_from_paths({int(m): w for m, w in wavs.items()}, algorithm=method,
                                                                 f0_cents=cents, seed=seed, doubtful=doubtful, b_values=b_values)
        out = {"deviations": {str(k): v for k, v in res.deviations.items()}, "used": res.used, "at_limit": res.at_limit,
               "excluded": res.excluded,
               "notes": {str(k): v for k, v in res.notes.items()}, "info": {k: v for k, v in res.info.items() if k != "alignment_cents"}}
    except Exception:  # noqa: BLE001
        out = {"error": traceback.format_exc()}
    out["seconds"] = time.perf_counter() - t0
    out["seed"] = seed
    _jwrite(p, out, key)
    return f"{method} {name} seed {seed}"


def compute(n_jobs: int, only: list[str] | None, phases: tuple[int, ...] = (0, 1, 2),
            settings: Settings | None = None, ds: dict | None = None, entropy_seeds: dict | None = None) -> None:
    """Run the engine over the datasets with `settings` (default: the default profile).  `ds` replaces the dataset
    registry (calibrate adds exported real sessions this way).  entropy_seeds: {set: [seeds]} (default ENTROPY_SEEDS; sets
    without an entry get [42]).  n_jobs <= 1 runs in this process."""
    seeds = ENTROPY_SEEDS if entropy_seeds is None else entropy_seeds
    settings = settings or default_settings()
    ds = datasets.registry() if ds is None else ds
    if only:
        ds = {k: v for k, v in ds.items() if k in only}
    # phase 1: per-note analysis (entropy needs the measured pitch of every note); phase 2: entropy variants
    t0 = time.time()
    for phase in phases:
        jobs = []
        for name, d in ds.items():
            if phase == 0:      # per-note analysis jobs (fine granularity: all cores stay busy)
                jobs += [(job_note, (name, m, w, settings)) for m, w in sorted(d["wavs"].items())]
            elif phase == 1:    # merge + Railsback/CRI per dataset (cheap once the notes are cached)
                jobs.append((job_analysis, (name, d["wavs"], settings)))
            else:
                for s_ in seeds.get(name, [42]):
                    for meth in ENTROPY_METHODS:
                        jobs.append((job_entropy, (name, d["wavs"], s_, meth, settings)))
        _run_jobs(jobs, n_jobs, t0)


def _run_jobs(jobs, n_jobs, t0):
    if n_jobs <= 1:
        for f, a in jobs:
            try:
                print(f"[{time.time()-t0:6.0f}s] done {f(*a)}", flush=True)
            except Exception:  # noqa: BLE001
                print("JOB FAILED", f.__name__, a[0], traceback.format_exc(), flush=True)
        return
    with ProcessPoolExecutor(max_workers=n_jobs) as ex:
        futs = {ex.submit(f, *a): (f.__name__, a[0]) for f, a in jobs}
        for fu in as_completed(futs):
            try:
                print(f"[{time.time()-t0:6.0f}s] done {fu.result()}", flush=True)
            except Exception:  # noqa: BLE001
                print("JOB FAILED", futs[fu], traceback.format_exc(), flush=True)


def main() -> None:
    ap = argparse.ArgumentParser()
    ap.add_argument("cmd", choices=["prepare", "compute", "report", "all"])
    ap.add_argument("--jobs", type=int, default=max(1, (os.cpu_count() or 2) - 1))
    ap.add_argument("--datasets", nargs="*")
    ap.add_argument("--profile", default="default", help="settings profile (backend/profiles/NAME.json)")
    ap.add_argument("--stage", choices=["analysis", "all"], default="all", help="analysis = per-note analysis + CRI + Railsback only (no entropy)")
    a = ap.parse_args()
    if a.cmd in ("prepare", "all"):
        datasets.make_shifted()
    if a.cmd in ("compute", "all"):
        compute(a.jobs, a.datasets, (0, 1) if a.stage == "analysis" else (0, 1, 2), settings=load_profile(a.profile).settings)
    if a.cmd in ("report", "all"):
        from . import report
        report.build(load_profile(a.profile).settings)


if __name__ == "__main__":
    main()
