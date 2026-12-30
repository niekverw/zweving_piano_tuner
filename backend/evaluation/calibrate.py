"""Recalibration: run a settings profile over every available set and score it against a baseline profile.

    cd backend
    venv/bin/python -m evaluation.calibrate --profile NAME [--baseline default] [--sets a,b,c]
                                            [--sessions-dir DIR] [--sweep railsback.w_smooth=0.005,0.01,0.02]

Sets: the synthetic pianos, Iowa (+ its shifted copies) as far as they exist under data/samples/, and every exported
real session found under --sessions-dir (default data/samples/sessions, or $PIANO_SESSIONS_DIR).  Sessions are only
READ.  Each set is tagged `calibration` or `holdout` in evaluation/calibration_sets.json.

Output (folder --out, default data/samples/results/calibration/<profile>_vs_<baseline>/):
    scorecard.md / scorecard.json            profile vs baseline, per set, per group, per-note failures
    sweep_<setting>.md / sweep_<setting>.json   with --sweep: one row per value
Measurements are cached per (WAV content, measurement settings) and tuning results per (measurement, method
settings) -- see evaluation/run.py -- so a profile that only changes a tuning setting measures nothing again.
"""
from __future__ import annotations

import argparse
import fnmatch
import json
import os
import sys
from pathlib import Path

os.environ.setdefault("OMP_NUM_THREADS", "1")
os.environ.setdefault("OPENBLAS_NUM_THREADS", "1")
os.environ.setdefault("MKL_NUM_THREADS", "1")

BACKEND = Path(__file__).resolve().parents[1]
if str(BACKEND) not in sys.path:
    sys.path.insert(0, str(BACKEND))

from engine.profiles import load_profile, Profile  # noqa: E402
from engine.settings import Settings  # noqa: E402
from . import datasets, report, run  # noqa: E402
from .paths import RESULTS, SAMPLES  # noqa: E402

CONFIG_PATH = Path(__file__).resolve().parent / "calibration_sets.json"
META = report.META_KEYS


# --------------------------------------------------------------------------------------------- sets and groups
def sessions_dir(arg: str | None = None) -> Path:
    return Path(arg or os.environ.get("PIANO_SESSIONS_DIR") or SAMPLES / "sessions")


def load_config(path: Path | None = None) -> dict:
    return json.loads((path or CONFIG_PATH).read_text())


def group_of(name: str, config: dict) -> str:
    for pattern, group in config.get("sets", {}).items():
        if fnmatch.fnmatch(name, pattern):
            return group
    return config.get("default_group", "calibration")


def session_sets(folder: Path) -> dict:
    """Exported real sessions (evaluation/export_session.py): <folder>/<session>/session.json + note_NNN.flac
    (older exports: .wav)."""
    out = {}
    if folder.is_dir():
        for d in sorted(folder.iterdir()):
            if d.is_dir() and (d / "session.json").is_file() and datasets.wav_map(d):
                out[f"session_{d.name}"] = {"wavs": datasets.wav_map(d), "kind": "session", "dir": d}
    return out


def available_sets(sessions: Path, only: list[str] | None = None) -> dict:
    ds = {**datasets.registry(), **session_sets(sessions)}
    if only:
        missing = [n for n in only if n not in ds]
        if missing:
            raise SystemExit(f"unknown set(s): {', '.join(missing)}.  Available: {', '.join(ds) or 'none'}")
        ds = {n: ds[n] for n in only}
    return ds


# --------------------------------------------------------------------------------------------- metrics
def _num(x):
    return x if isinstance(x, (int, float)) and x == x else None


def collect(settings: Settings, ds: dict, jobs: int = 1, entropy: bool = True) -> dict:
    """Run the engine (cached) and return {set: {"metrics": {name: value}, "failures": [...]}}.
    Every metric is an error or a rate: LOWER IS BETTER."""
    run.compute(jobs, list(ds), (0, 1, 2) if entropy else (0, 1), settings=settings, ds=ds, entropy_seeds={})
    report.configure(settings)
    out = {}
    for name, d in ds.items():
        ana = report._load(run.raw_dir(settings) / f"analysis_{name}.json")
        if not ana:
            out[name] = {"metrics": {}, "failures": [], "note": "no analysis produced"}
            continue
        notes = {int(m): v for m, v in ana.items() if m not in META}
        n = len(notes)
        metrics = {"notes_n": float(n)}
        failures = []
        err = [m for m, v in notes.items() if "error" in v]
        nof0 = [m for m, v in notes.items() if "error" not in v and v.get("f0_hz") is None]
        susp = [m for m, v in notes.items() if "error" not in v and v.get("suspect")]
        noB = [m for m, v in notes.items() if "error" not in v and not v.get("B")]
        for key, ms in (("error_rate", err), ("pitch_missing_rate", nof0), ("suspect_rate", susp), ("b_missing_rate", noB)):
            metrics[key] = len(ms) / max(1, n)
        for m in err:
            failures.append({"midi": m, "kind": "analysis_error", "detail": str(notes[m]["error"])[:120]})
        for m in nof0:
            failures.append({"midi": m, "kind": "pitch_not_measured", "detail": notes[m].get("pitch_reason", "")})
        for m in susp:
            failures.append({"midi": m, "kind": "suspect", "detail": str(notes[m].get("suspect_reasons", ""))[:120]})
        for m in noB:
            failures.append({"midi": m, "kind": "no_B", "detail": ""})
        if d["kind"] == "synth":
            _truth_metrics(name, metrics, failures)
        if d["kind"] == "shifted":
            sc = report.shifted_scores(name)
            allr = sc.get("shift_error_pyin", {}).get("all", {})
            for k, key in (("median_abs", "shift_err_median_c"), ("fail_rate", "shift_err_fail_rate")):
                if _num(allr.get(k)) is not None:
                    metrics[key] = float(allr[k])
        if d["kind"] in ("session", "iowa"):
            _internal_metrics(notes, d["wavs"], metrics)
        tuning = report.synth_tuning(name)["methods"] if d["kind"] == "synth" else {}
        for meth in report.METHODS:
            dev, raw = report._dev(name, meth)
            if dev is None:
                if raw is not None:
                    metrics[f"{meth}.failed_n"] = 1.0
                    failures.append({"midi": None, "kind": f"{meth}_failed", "detail": str(raw.get("error", ""))[-120:]})
                continue
            from . import metrics as M
            sm = M.smoothness(dev)["rms_second_diff"]
            if _num(sm) is not None:
                metrics[f"{meth}.second_diff_c"] = float(sm)
            metrics[f"{meth}.missing_n"] = float(len([m for m in notes if m not in dev]))
            if d["kind"] in ("session", "iowa"):      # no truth: how much of the curve is not measured, and how it beats
                metrics[f"{meth}.extrapolated_n"] = float(len((raw or {}).get("extrapolated", [])))
                metrics[f"{meth}.excluded_n"] = float(len((raw or {}).get("excluded", [])))
                Bm = {int(m): (v.get("B") or v.get("B_fit")) for m, v in notes.items() if (v.get("B") or v.get("B_fit"))}
                bs = M.beat_summary(dev, Bm).get("all")
                if bs:
                    metrics[f"{meth}.octave_mismatch_c"] = bs["rms_cents"]
            ref = tuning.get(meth, {}).get("ref2:1", {}).get("all", {})
            if _num(ref.get("rms")) is not None:
                metrics[f"{meth}.ref2:1_rms_c"] = float(ref["rms"])
        out[name] = {"metrics": metrics, "failures": failures}
    return out


def _internal_metrics(notes: dict, wavs: dict, metrics: dict) -> None:
    """Metrics that need no ground truth (real pianos): stored f0 sigma, and the inconsistency between the model's
    first partial f1 and the interpolated partial-1 FFT peak of the same 2-s window (cents; 0 = they agree)."""
    import numpy as np
    import soundfile as sf
    sig = [v["f0_sigma_cents"] for v in notes.values() if v.get("f0_sigma_cents") is not None]
    if sig:
        metrics["f0_sigma_median_c"] = float(np.median(sig))
    inc = []
    for m, v in notes.items():
        if not v.get("f1_hz") or int(m) not in wavs:
            continue
        y, sr = sf.read(wavs[int(m)])
        y = y if y.ndim == 1 else y.mean(1)
        on = int(np.argmax(np.convolve(y ** 2, np.ones(441) / 441, "same") > 0.05 * np.max(np.convolve(y ** 2, np.ones(441) / 441, "same"))))
        g = y[on + int(0.08 * sr): on + int(2.08 * sr)]
        sp = np.abs(np.fft.rfft(g * np.hanning(len(g)), 2 ** 20)); f = np.arange(len(sp)) * sr / 2 ** 20
        et = 440.0 * 2 ** ((int(m) - 69) / 12)
        i = np.where((f > et * 2 ** (-90 / 1200)) & (f < et * 2 ** (90 / 1200)))[0]
        a, b, c = np.log(sp[[i[np.argmax(sp[i])] - 1, i[np.argmax(sp[i])], i[np.argmax(sp[i])] + 1]] + 1e-20)
        pk = f[i[np.argmax(sp[i])]] + 0.5 * (a - c) / (a - 2 * b + c) * (f[1] - f[0])
        inc.append(abs(1200 * np.log2(v["f1_hz"] / pk)))
    if inc:
        metrics["partial1_inconsistency_median_c"] = float(np.median(inc))
        metrics["partial1_inconsistency_p90_c"] = float(np.percentile(inc, 90))


def _truth_metrics(name: str, metrics: dict, failures: list) -> None:
    e = report.estimator_errors(name)
    for key, short in (("fit_f0_vs_f0", "f0"), ("fit_f1_vs_f1", "f1"), ("pfd_B_rel", "pfd_B"), ("fit_B_rel", "fit_B"),
                       ("nmf_B_rel", "nmf_B")):
        a = e.get(key, {}).get("all", {})
        unit = "c" if short in ("f0", "f1") else "rel"
        for stat, suffix in (("median_abs", f"median_{unit}"), ("p90_abs", f"p90_{unit}"), ("fail_rate", "fail_rate")):
            if _num(a.get(stat)) is not None:
                metrics[f"{short}_{suffix}"] = float(a[stat])
    thr = {"fit_f0_vs_f0": report.PITCH_FAIL_CENTS, "pfd_B_rel": report.B_FAIL_REL}
    for key, kind in (("fit_f0_vs_f0", "f0_wrong"), ("pfd_B_rel", "pfd_B_wrong")):
        for m_s, v in e.get("_raw", {}).get(key, {}).items():
            if v is not None and abs(v) > thr[key]:
                failures.append({"midi": int(m_s), "kind": kind, "detail": f"error {v:+.3g}"})


# --------------------------------------------------------------------------------------------- comparison
def noise_for(metric: str, config: dict) -> float:
    noise = config.get("noise", {})
    for suffix, value in noise.items():
        if not suffix.startswith("_") or suffix == "_comment":
            continue
        if metric.endswith(suffix):
            return float(value)
    return float(noise.get("default", 0.05))


def compare(base: dict, prof: dict, config: dict) -> dict:
    """Per set: metrics that moved beyond the noise threshold, and which per-note failures appeared / went away."""
    res = {}
    for name in prof:
        b, p = base.get(name, {}), prof[name]
        rows = []
        for metric in sorted(set(b.get("metrics", {})) & set(p["metrics"])):
            if metric == "notes_n":
                continue
            x, y = b["metrics"][metric], p["metrics"][metric]
            thr = noise_for(metric, config)
            delta = y - x
            verdict = "worse" if delta > thr else "better" if delta < -thr else "same"
            rows.append({"metric": metric, "baseline": x, "profile": y, "delta": delta, "noise": thr, "verdict": verdict})
        fb = {(f["midi"], f["kind"]) for f in b.get("failures", [])}
        fp = {(f["midi"], f["kind"]) for f in p["failures"]}
        detail = {(f["midi"], f["kind"]): f["detail"] for f in p["failures"]}
        res[name] = {"metrics": rows,
                     "new_failures": [{"midi": m, "kind": k, "detail": detail.get((m, k), "")} for m, k in sorted(fp - fb, key=str)],
                     "fixed_failures": [{"midi": m, "kind": k} for m, k in sorted(fb - fp, key=str)],
                     "failures_baseline": len(fb), "failures_profile": len(fp)}
    return res


def group_summary(comp: dict, groups: dict) -> dict:
    out = {}
    for g in ("calibration", "holdout"):
        better = worse = same = 0
        for name, c in comp.items():
            if groups[name] != g:
                continue
            for r in c["metrics"]:
                better += r["verdict"] == "better"
                worse += r["verdict"] == "worse"
                same += r["verdict"] == "same"
        out[g] = {"sets": sorted(n for n in comp if groups[n] == g), "better": better, "worse": worse, "same": same,
                  "net": better - worse}
    return out


def warnings_for(summary: dict) -> list[str]:
    cal, hold = summary["calibration"], summary["holdout"]
    out = []
    if not hold["sets"]:
        out.append("No holdout set in this run: nothing tells you whether the change generalises.")
    if not cal["sets"]:
        out.append("No calibration set in this run.")
    if cal["net"] > 0 and hold["net"] < 0:
        out.append(f"WARNING: helps calibration ({cal['better']} better / {cal['worse']} worse) but hurts holdout "
                   f"({hold['better']} better / {hold['worse']} worse).  This may be overfitting to the calibration pianos.")
    elif cal["net"] > 0 and hold["worse"] > 0:
        out.append(f"NOTE: helps calibration but {hold['worse']} holdout metric(s) got worse; look at them before accepting.")
    return out


# --------------------------------------------------------------------------------------------- markdown
def _f(x):
    return "-" if x is None else (f"{x:.4g}")


def scorecard_md(title: str, prof: Profile, base: Profile, comp: dict, groups: dict, summary: dict, warns: list,
                 only_changed: bool = True) -> str:
    L = [f"# {title}", "",
         f"* profile `{prof.name}`: settings hash `{prof.settings.hash()}`, measurement hash `{prof.settings.measurement_hash()}`",
         f"* baseline `{base.name}`: settings hash `{base.settings.hash()}`, measurement hash `{base.settings.measurement_hash()}`",
         "* every metric is an error or a failure rate: lower is better; 'noise' is the smallest move that counts (evaluation/calibration_sets.json)", ""]
    if prof.overrides:
        L += ["## What the profile changes", ""] + [f"* `{k}` = `{v}`: {r}" for k, v, r in prof.overrides] + [""]
    L += ["## Verdict", ""]
    for g in ("calibration", "holdout"):
        s = summary[g]
        L.append(f"* **{g}** ({', '.join(s['sets']) or 'no sets'}): {s['better']} better, {s['worse']} worse, {s['same']} within noise")
    L.append("")
    for w in warns:
        L += [f"> {w}", ""]
    for g in ("calibration", "holdout"):
        names = summary[g]["sets"]
        if not names:
            continue
        L += [f"## {g.capitalize()} sets", ""]
        for name in names:
            c = comp[name]
            L += [f"### {name}", ""]
            rows = [r for r in c["metrics"] if r["verdict"] != "same"] if only_changed else c["metrics"]
            if rows:
                L += ["| metric | baseline | profile | change | noise | |", "|---|---|---|---|---|---|"]
                for r in sorted(rows, key=lambda r: (r["verdict"] != "worse", r["metric"])):
                    L.append(f"| {r['metric']} | {_f(r['baseline'])} | {_f(r['profile'])} | {r['delta']:+.4g} | {_f(r['noise'])} | {r['verdict']} |")
            else:
                L.append("No metric moved beyond the noise threshold.")
            L += ["", f"Per-note failures: baseline {c['failures_baseline']}, profile {c['failures_profile']}."]
            if c["new_failures"]:
                L.append("* new with the profile: " + "; ".join(
                    f"{'-' if f['midi'] is None else f['midi']} {f['kind']}" for f in c["new_failures"][:30]) + (" ..." if len(c["new_failures"]) > 30 else ""))
            if c["fixed_failures"]:
                L.append("* fixed by the profile: " + "; ".join(
                    f"{'-' if f['midi'] is None else f['midi']} {f['kind']}" for f in c["fixed_failures"][:30]) + (" ..." if len(c["fixed_failures"]) > 30 else ""))
            L.append("")
    return "\n".join(L)




def sweep_md(key: str, base: Profile, rows: list, config: dict) -> str:
    L = [f"# Sweep of `{key}` (baseline `{base.name}`, settings hash `{base.settings.hash()}`)", "",
         "One row per value; each is compared with the baseline.  Counts are metrics beyond the noise threshold.", "",
         "| value | settings hash | calibration better | calibration worse | holdout better | holdout worse | warnings |",
         "|---|---|---|---|---|---|---|"]
    for r in rows:
        s = r["summary"]
        L.append(f"| {r['value']} | `{r['settings_hash']}` | {s['calibration']['better']} | {s['calibration']['worse']} | "
                 f"{s['holdout']['better']} | {s['holdout']['worse']} | {'; '.join(w.split(':')[0] for w in r['warnings']) or '-'} |")
    # the metrics that move most across the sweep
    moves: dict[tuple, list] = {}
    for r in rows:
        for name, c in r["comparison"].items():
            for m in c["metrics"]:
                moves.setdefault((name, m["metric"]), []).append((r["value"], m["delta"], m["noise"], m["verdict"]))
    interesting = sorted(((k, v) for k, v in moves.items() if any(x[3] != "same" for x in v)),
                         key=lambda kv: -max(abs(x[1]) / max(x[2], 1e-12) for x in kv[1]))[:15]
    if interesting:
        L += ["", "## Metrics that move most (change versus baseline)", "",
              "| set / metric | " + " | ".join(str(r["value"]) for r in rows) + " |", "|---|" + "---|" * len(rows)]
        for (name, metric), v in interesting:
            byv = {str(x[0]): x for x in v}
            L.append(f"| {name} / {metric} | " + " | ".join(
                (f"{byv[str(r['value'])][1]:+.3g}" + ("" if byv[str(r['value'])][3] == "same" else " *")) if str(r['value']) in byv else "-" for r in rows) + " |")
        L += ["", "(* = beyond noise)"]
    return "\n".join(L)


# --------------------------------------------------------------------------------------------- main
def parse_value(text: str):
    try:
        return json.loads(text)
    except json.JSONDecodeError:
        return text


def run_calibration(profile: str, baseline: str, only: list[str] | None, sessions: Path, out: Path, jobs: int,
                    sweep: str | None, entropy: bool = True, config_path: Path | None = None) -> Path:
    config = load_config(config_path)
    ds = available_sets(sessions, only)
    if not ds:
        raise SystemExit("no sets available (data/samples/ has no synthetic piano, Iowa or exported session)")
    groups = {n: group_of(n, config) for n in ds}
    prof, base = load_profile(profile), load_profile(baseline)
    print(f"sets: {', '.join(f'{n} [{g}]' for n, g in groups.items())}", flush=True)
    base_res = collect(base.settings, ds, jobs, entropy)
    out.mkdir(parents=True, exist_ok=True)
    if sweep:
        key, _, vals = sweep.partition("=")
        values = [parse_value(v) for v in (vals.split(";") if ";" in vals else vals.split(","))]
        rows = []
        for v in values:
            st = prof.settings.with_overrides({key: v})
            res = collect(st, ds, jobs, entropy)
            comp = compare(base_res, res, config)
            summ = group_summary(comp, groups)
            rows.append({"value": v, "settings_hash": st.hash(), "measurement_hash": st.measurement_hash(),
                         "summary": summ, "warnings": warnings_for(summ), "comparison": comp})
        fname = key.replace(".", "_")
        (out / f"sweep_{fname}.json").write_text(json.dumps({"key": key, "baseline": baseline, "profile": profile,
                                                           "groups": groups, "rows": rows}, indent=1))
        (out / f"sweep_{fname}.md").write_text(sweep_md(key, base, rows, config))
        print("wrote", out / f"sweep_{fname}.md")
        return out / f"sweep_{fname}.md"
    res = collect(prof.settings, ds, jobs, entropy) if prof.settings.hash() != base.settings.hash() else base_res
    comp = compare(base_res, res, config)
    summ = group_summary(comp, groups)
    warns = warnings_for(summ)
    card = {"profile": prof.to_summary(), "baseline": base.to_summary(), "groups": groups, "summary": summ,
            "warnings": warns, "comparison": comp, "results": {"profile": res, "baseline": base_res}}
    (out / "scorecard.json").write_text(json.dumps(card, indent=1))
    (out / "scorecard.md").write_text(scorecard_md(f"Scorecard: {profile} vs {baseline}", prof, base, comp, groups, summ, warns))
    print("wrote", out / "scorecard.md")
    return out / "scorecard.md"


def main() -> None:
    ap = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    ap.add_argument("--profile", required=True, help="profile to evaluate (backend/profiles/NAME.json)")
    ap.add_argument("--baseline", default="default", help="profile to compare against (default: default)")
    ap.add_argument("--sets", help="comma separated set names (default: every available set)")
    ap.add_argument("--sessions-dir", help="folder of exported real sessions (read only)")
    ap.add_argument("--sweep", help="key=v1,v2,v3: run ONE setting over values (starting from --profile); use ; to separate list values")
    ap.add_argument("--out", help="output folder")
    ap.add_argument("--jobs", type=int, default=1, help="worker processes (default 1: the machine may be shared)")
    ap.add_argument("--skip-entropy", action="store_true", help="skip the slow entropy methods")
    ap.add_argument("--config", help="set-group config (default evaluation/calibration_sets.json)")
    a = ap.parse_args()
    out = Path(a.out) if a.out else RESULTS / "calibration" / (f"{a.profile}_vs_{a.baseline}" + (f"_sweep_{a.sweep.split('=')[0]}" if a.sweep else ""))
    run_calibration(a.profile, a.baseline, a.sets.split(",") if a.sets else None, sessions_dir(a.sessions_dir), out, a.jobs,
                    a.sweep, not a.skip_entropy, Path(a.config) if a.config else None)


if __name__ == "__main__":
    main()
