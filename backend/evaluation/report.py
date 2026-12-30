"""Turn cached engine outputs (data/samples/results/raw) into CSV / JSON / markdown (+PNG if matplotlib exists)."""
from __future__ import annotations

import csv
import json
import math
from pathlib import Path

import numpy as np

from . import metrics as M
from . import synth
from .paths import RESULTS, SHIFTED, SYNTH

RAW = RESULTS / "raw"
META_KEYS = ("code_version", "cache_key")      # bookkeeping keys of cached analysis files, not notes

# The cached results live in folders chosen by the settings (run.raw_dir / run.tuning_dir); configure() picks them.
_CTX: dict = {"settings": None}


def configure(settings=None) -> None:
    """Read results made with these settings (default: the default profile) from now on."""
    from engine.profiles import default_settings
    _CTX["settings"] = settings or default_settings()


def _mdir() -> Path:
    from .run import raw_dir
    if _CTX["settings"] is None:
        configure()
    return raw_dir(_CTX["settings"])


def _tdir(method: str) -> Path:
    from .run import tuning_dir
    if _CTX["settings"] is None:
        configure()
    return tuning_dir(_CTX["settings"], method)
SYNTH_SETS = [f"synth_{v}" for v in synth.VARIANTS]
from engine.methods import METHODS, result_file
PITCH_FAIL_CENTS = 10.0       # |pitch error| above this = failure
B_FAIL_REL = 0.5              # |B error|/B above this (or B<=0 / error) = failure


def _load(p: Path):
    """Json or None.  A cached raw/ result produced by OTHER engine code (different code_version) counts as missing."""
    if not p.exists():
        return None
    d = json.loads(p.read_text())
    if RAW in p.parents:
        from .run import KEYS, stage_of
        if isinstance(d, dict) and d.get("code_version") != KEYS[stage_of(p)]:
            return None
    return d


def _dev(name: str, method: str, seed: int = 42):
    f = _tdir(method) / result_file(name, method, seed)
    d = _load(f)
    if d is None:
        return None, None
    if "error" in d:
        return None, d
    return {int(k): float(v) for k, v in d["deviations"].items()}, d


def _truth(name: str):
    t = _load(SYNTH / name.replace("synth_", "") / "truth.json")
    return {int(k): v for k, v in t.items()} if t else None


# --------------------------------------------------------------------------- estimator accuracy
def estimator_errors(name: str) -> dict:
    """error = estimate - truth.  None (not measured / invalid) counts as a FAILURE in `fail`; median/p90 are over the
    measured ones only, so read them together with `fail`."""
    ana, tr = _load(_mdir() / f"analysis_{name}.json"), _truth(name)
    if not ana or not tr:
        return {}
    keys = ("fit_f0_vs_f0", "fit_f1_vs_f1", "nmf_f0_vs_f0", "pfd_B_rel", "fit_B_rel", "nmf_B_rel")
    out = {k: {} for k in keys}
    pfd_invalid = 0
    n = 0
    for m_s, a in ana.items():
        if m_s in META_KEYS:
            continue
        m = int(m_s)
        T = tr[m]
        bad = "error" in a
        n += 1
        rel = lambda est, true: None if bad or not est or est <= 0 else float((est - true) / true)  # noqa: E731
        out["fit_f0_vs_f0"][m] = None if bad or a.get("f0_hz") is None else float(M.cents(a["f0_hz"], T["f0_true_hz"]))
        out["fit_f1_vs_f1"][m] = None if bad or a.get("f1_hz") is None else float(M.cents(a["f1_hz"], T["f1_true_hz"]))
        out["nmf_f0_vs_f0"][m] = None if bad or a.get("f0_hz_joint") is None else float(M.cents(a["f0_hz_joint"], T["f0_true_hz"]))
        out["pfd_B_rel"][m] = rel(a.get("B"), T["B_true"])
        out["fit_B_rel"][m] = rel(a.get("B_fit"), T["B_true"])
        out["nmf_B_rel"][m] = rel(a.get("B_joint"), T["B_true"])
        if not bad and not a.get("B"):
            pfd_invalid += 1
    res = {}
    for k, e in out.items():
        if e:
            res[k] = M.summarize_errors(e, B_FAIL_REL if "B_rel" in k else PITCH_FAIL_CENTS)
    res["_pfd_invalid_rate"] = pfd_invalid / max(1, n)
    res["_raw"] = {k: {str(m): v for m, v in e.items()} for k, e in out.items()}
    return res


def shifted_scores(name: str) -> dict:
    """Part 3: recovered shift relative to the UNSHIFTED Iowa note (true original pitch unknown)."""
    ref, sh = _load(_mdir() / "analysis_iowa.json"), _load(_mdir() / f"analysis_{name}.json")
    tr = _load(SHIFTED / name / "truth.json")
    if not (ref and sh and tr):
        return {}
    e = {"pyin": {}, "nmf": {}}
    brat = {"pfd": {}, "nmf": {}}
    for m_s, a in sh.items():
        r = ref.get(m_s)
        if m_s in META_KEYS or m_s not in tr:
            continue
        if not r or "error" in a or "error" in r:
            e["pyin"][int(m_s)] = None
            e["nmf"][int(m_s)] = None
            continue
        t = tr[m_s]["shift_cents"]
        e["pyin"][int(m_s)] = None if (a.get("f0_hz") is None or r.get("f0_hz") is None) else float(M.cents(a["f0_hz"], r["f0_hz"]) - t)
        e["nmf"][int(m_s)] = None if (a.get("f0_hz_joint") is None or r.get("f0_hz_joint") is None) else float(M.cents(a["f0_hz_joint"], r["f0_hz_joint"]) - t)
        if a.get("B") and r.get("B"):
            brat["pfd"][int(m_s)] = float(a["B"] / r["B"] - 1)
        if a.get("B_joint") and r.get("B_joint"):
            brat["nmf"][int(m_s)] = float(a["B_joint"] / r["B_joint"] - 1)
    return {"shift_error_pyin": M.summarize_errors(e["pyin"], PITCH_FAIL_CENTS),
            "shift_error_nmf": M.summarize_errors(e["nmf"], PITCH_FAIL_CENTS),
            "B_ratio_change_pfd": M.summarize_errors(brat["pfd"], B_FAIL_REL),
            "B_ratio_change_nmf": M.summarize_errors(brat["nmf"], B_FAIL_REL)}


# --------------------------------------------------------------------------- tuning-curve scoring (synthetic truth)
def score_curve(dev: dict[int, float], B: dict[int, float], f1_off: dict[int, float] | None = None) -> dict:
    """All method-independent measures for one curve.  If f1_off is given the curve is interpreted as the
    deviation of the FIRST PARTIAL and converted to an f0 deviation (dev_f0 = dev - f1_off)."""
    if f1_off is not None:
        dev = {m: v - f1_off[m] for m, v in dev.items()}
    s = {"A4_dev": dev.get(69), **M.smoothness(dev)}
    for j in (1, 2, 3):
        ref = M.reference_curve(B, j)
        s[f"ref{2*j}:{j}"] = M.curve_distance(dev, ref)
        s[f"beat{2*j}:{j}"] = M.beat_summary(dev, B, j)
    s["fifth3:2"] = M.fifth_beat_summary(dev, B)
    return s


def synth_tuning(name: str) -> dict:
    tr = _truth(name)
    if not tr:
        return {}
    B = {m: t["B_true"] for m, t in tr.items()}
    out = {"baselines": {}, "methods": {}}
    out["baselines"]["ET (all zeros)"] = score_curve({m: 0.0 for m in B}, B)
    for j in (1, 2, 3):
        out["baselines"][f"PERFECT ref {2*j}:{j}"] = score_curve(M.reference_curve(B, j), B)
    out["baselines"]["WRONG: -(ref 2:1)"] = score_curve({m: -v for m, v in M.reference_curve(B, 1).items()}, B)
    for meth in METHODS:
        dev, raw = _dev(name, meth)
        if dev is None:
            out["methods"][meth] = {"failed": True, "detail": (raw or {}).get("error", "missing")[-300:] if raw else "not run"}
            continue
        miss = [m for m in range(21, 109) if m not in dev]
        sc = score_curve(dev, B)
        sc.update({"seconds": raw["seconds"], "missing_keys": miss, "dev": {str(k): v for k, v in dev.items()}})
        if raw.get("analysis_seconds_needed") is not None:
            sc["seconds_incl_analysis"] = raw["seconds"] + raw["analysis_seconds_needed"]
        out["methods"][meth] = sc
        if raw.get("at_limit") is not None:
            sc["at_limit"] = raw["at_limit"]
            sc["used_n"] = len(raw.get("used", []))
    return out


# --------------------------------------------------------------------------- sensitivity
def sensitivity(base: str, others: list[str]) -> dict:
    res = {}
    for meth in METHODS:
        b, _ = _dev(base, meth)
        if b is None:
            continue
        for o in others:
            d, _ = _dev(o, meth)
            if d is not None:
                res.setdefault(meth, {})[o] = M.curve_change(d, b)
    return res


def entropy_seed_spread(name: str) -> dict:
    devs = []
    for s in (42, 1, 2, 3):
        d, _ = _dev(name, "entropy", s)
        if d is not None:
            devs.append((s, d))
    if len(devs) < 2:
        return {}
    keys = sorted(set.intersection(*[set(d) for _, d in devs]))
    A = np.array([[d[k] for k in keys] for _, d in devs])
    pair = [float(np.sqrt(np.mean((A[i] - A[j]) ** 2))) for i in range(len(A)) for j in range(i + 1, len(A))]
    per_key_std = A.std(axis=0, ddof=1)
    by_reg = {}
    for r, (lo, hi) in M.REGISTERS.items():
        idx = [i for i, k in enumerate(keys) if lo <= k <= hi]
        if idx:
            by_reg[r] = {"mean_std": float(per_key_std[idx].mean()), "max_std": float(per_key_std[idx].max())}
    return {"seeds": [s for s, _ in devs], "mean_per_key_std": float(per_key_std.mean()),
            "max_per_key_std": float(per_key_std.max()), "pairwise_rms_min": min(pair), "pairwise_rms_max": max(pair),
            "by_register": by_reg, "runtimes_s": [_dev(name, "entropy", s)[1]["seconds"] for s, _ in devs]}


def cri_mat_diagnostics(name: str) -> dict:
    """How often CRI's MAT stage silently fell back to f0=f_ET (core.py:~440 except branch) and how accurate it is."""
    d = _load(_tdir("cri") / f"tuning_{name}_cri.json")
    tr = _truth(name)
    if not d or "per_note" not in d or not tr:
        return {}
    fb, ferr, bratio, reg_fb = 0, [], [], {r: [0, 0] for r in M.REGISTERS}
    for m_s, p in d["per_note"].items():
        m = int(m_s)
        fell = p["f0_mat"] is None
        reg = M.register_of(m)
        reg_fb[reg][1] += 1
        if fell:
            fb += 1
            reg_fb[reg][0] += 1
        else:
            ferr.append(abs(float(M.cents(p["f0_mat"], tr[m]["f0_true_hz"]))))
        if p["B_mat"]:
            bratio.append(p["B_mat"] / tr[m]["B_true"])
    br = np.array(bratio)
    return {"fallback_to_ET_f0": fb, "n": len(d["per_note"]), "fallback_by_register": {r: f"{a}/{b}" for r, (a, b) in reg_fb.items()},
            "median_abs_f0_err_cents_nonfallback": float(np.median(ferr)) if ferr else None,
            "B_mat/B_true median": float(np.median(br)), "B_mat/B_true p10-p90": [float(np.percentile(br, 10)), float(np.percentile(br, 90))],
            "share_B_off_by_>2x": float(np.mean((br > 2) | (br < 0.5)))}


def method_agreement(name: str) -> dict:
    ds = {m: _dev(name, m)[0] for m in METHODS}
    out = {}
    for a in METHODS:
        for b in METHODS:
            if a < b and ds[a] and ds[b]:
                out[f"{a} vs {b}"] = M.curve_change(ds[a], ds[b])
    return out


# --------------------------------------------------------------------------- output
def _fmt(x, p=2):
    return "-" if x is None or (isinstance(x, float) and not math.isfinite(x)) else f"{x:.{p}f}"


def build(settings=None) -> None:
    configure(settings)
    RESULTS.mkdir(parents=True, exist_ok=True)
    S: dict = {"estimators": {}, "shifted": {}, "tuning": {}, "sensitivity": {}, "entropy_seeds": {}, "iowa": {}}
    for n in SYNTH_SETS:
        e = estimator_errors(n)
        if e:
            S["estimators"][n] = e
    for d in sorted(SHIFTED.iterdir()) if SHIFTED.exists() else []:
        sc = shifted_scores(d.name)
        if sc:
            S["shifted"][d.name] = sc
    for n in SYNTH_SETS:
        t = synth_tuning(n)
        if t:
            S["tuning"][n] = t
    S["cri_mat"] = {n: cri_mat_diagnostics(n) for n in SYNTH_SETS if cri_mat_diagnostics(n)}
    S["sensitivity"]["synth"] = sensitivity("synth_clean", [n for n in SYNTH_SETS if n != "synth_clean"])
    S["sensitivity"]["iowa"] = sensitivity("iowa", [d.name for d in sorted(SHIFTED.iterdir())] if SHIFTED.exists() else [])
    for n in ("synth_clean", "iowa"):
        s = entropy_seed_spread(n)
        if s:
            S["entropy_seeds"][n] = s
    S["iowa"]["agreement"] = method_agreement("iowa")
    S["iowa"]["methods"] = {}
    for meth in METHODS:
        dev, raw = _dev("iowa", meth)
        if dev is not None:
            S["iowa"]["methods"][meth] = {"seconds": raw["seconds"], "at_limit": raw.get("at_limit"), "filled": raw.get("filled"), "A4_dev": dev.get(69), **M.smoothness(dev),
                                          "dev": {str(k): v for k, v in dev.items()}, "missing": [m for m in range(21, 109) if m not in dev]}
    # strip raw arrays from the JSON that humans read; keep them in a separate file
    raw_err = {n: e.pop("_raw") for n, e in S["estimators"].items() if "_raw" in e}
    (RESULTS / "summary.json").write_text(json.dumps(S, indent=1))
    (RESULTS / "estimator_errors_per_note.json").write_text(json.dumps(raw_err))
    _write_csvs(S)
    (RESULTS / "report.md").write_text(_markdown(S))
    _plots(S)
    print("wrote", RESULTS / "report.md")


def _write_csvs(S) -> None:
    with open(RESULTS / "estimator_errors.csv", "w", newline="") as f:
        w = csv.writer(f)
        w.writerow(["dataset", "estimator", "register", "n", "fail_rate", "median_abs", "mean_abs", "p90_abs", "bias_median"])
        for ds, e in S["estimators"].items():
            for est, regs in e.items():
                if est.startswith("_"):
                    continue
                for reg, v in regs.items():
                    w.writerow([ds, est, reg, v.get("n"), v.get("fail_rate"), v.get("median_abs"), v.get("mean_abs"),
                                v.get("p90_abs"), v.get("bias_median")])
    with open(RESULTS / "tuning_summary.csv", "w", newline="") as f:
        w = csv.writer(f)
        cols = ["dataset", "method", "seconds", "A4_dev", "rms_second_diff", "ref2:1_rms", "ref4:2_rms", "ref6:3_rms",
                "beat2:1_rms_cents", "beat4:2_rms_cents", "beat6:3_rms_cents", "fifth3:2_mean_beat_hz", "missing_keys"]
        w.writerow(cols)
        for ds, t in S["tuning"].items():
            for meth, v in {**t["baselines"], **t["methods"]}.items():
                if v.get("failed"):
                    w.writerow([ds, meth, "FAILED"])
                    continue
                g = lambda k, r="all", f="rms": v.get(k, {}).get(r, {}).get(f)  # noqa: E731
                w.writerow([ds, meth, v.get("seconds"), v.get("A4_dev"), v.get("rms_second_diff"), g("ref2:1"), g("ref4:2"),
                            g("ref6:3"), g("beat2:1", f="rms_cents"), g("beat4:2", f="rms_cents"), g("beat6:3", f="rms_cents"),
                            g("fifth3:2", f="mean_beat_hz"), len(v.get("missing_keys", []))])
    with open(RESULTS / "sensitivity.csv", "w", newline="") as f:
        w = csv.writer(f)
        w.writerow(["family", "method", "variant", "rms_change", "max_abs_change", "mean_shift", "rms_after_mean_removed"])
        for fam, d in S["sensitivity"].items():
            for meth, v in d.items():
                for o, c in v.items():
                    w.writerow([fam, meth, o, c.get("rms"), c.get("max_abs"), c.get("mean_shift"), c.get("rms_after_mean_removed")])


def _markdown(S) -> str:
    L = ["# Piano tuning benchmark report (generated)", "",
         "All numbers come from `python -m evaluation.run report`; engine outputs are cached in `raw/`.",
         "Truth: synthetic notes have exactly known f0 (model parameter), first partial, B and detuning; "
         "real Iowa notes have NO truth (only relative shifts are scored). See `evaluation/synth.py` docstring.", ""]
    L += ["## 0. What the tuning methods return, and which measures favour whom", "",
          "All methods return `{midi: cents}` = TARGET deviation of the note's MODEL FUNDAMENTAL f0 from 12-ET (A4=440) "
          "(engine/models.py convention; entropy aligns the whole spectrum on the measured f0, so its shift is a deviation of f0 too). "
          "`entropy` = Szwajcowski & Pilch 2020, as published (ENT-20).",
          "", "Favouring: (a) distance to the 2:1 reference and 2:1 octave beats favour `railsback_*` (same equation: circular); "
          "(b) fixed reference curves never listen to the piano and rankings flip with other B curves: curve differences under about 0.5 cent are noise, "
          "do not rank methods on them; (c) the references anchor every pitch class at 0 in MIDI 60-71, Railsback here anchors A4 only and "
          "ties the pitch classes by smoothness, so an offset of ~1 cent is a convention difference; (d) the fifth beat is inherently non-zero in ET.", ""]
    L += ["## 1. Per-note estimators on synthetic notes (error = estimate - truth)", "",
          f"Failure: pitch |err| > {PITCH_FAIL_CENTS:g} cents (or no voiced frames); B |rel err| > {B_FAIL_REL:g} or B<=0.", ""]
    for ds, e in S["estimators"].items():
        L += [f"### {ds}  (PFD invalid/not measured: {e['_pfd_invalid_rate']:.0%})", "",
              "| estimator | register | n | fail | median abs | p90 abs | bias |", "|---|---|---|---|---|---|---|"]
        for est, regs in e.items():
            if est.startswith("_"):
                continue
            unit = "rel" if "B_rel" in est else "c"
            for reg, v in regs.items():
                L.append(f"| {est} | {reg} | {v['n']} | {v['fail_rate']:.0%} | {_fmt(v.get('median_abs'), 3 if unit=='rel' else 2)} {unit} | "
                         f"{_fmt(v.get('p90_abs'), 3 if unit=='rel' else 2)} | {_fmt(v.get('bias_median'), 3 if unit=='rel' else 2)} |")
        L.append("")
    L += ["## 2. Real Iowa notes shifted by known cents (error = recovered shift - true shift, relative to the unshifted note)", ""]
    for ds, e in S["shifted"].items():
        L += [f"### {ds}", "", "| quantity | register | n | fail | median abs | p90 abs | bias |", "|---|---|---|---|---|---|---|"]
        for q, regs in e.items():
            for reg, v in regs.items():
                L.append(f"| {q} | {reg} | {v['n']} | {v['fail_rate']:.0%} | {_fmt(v.get('median_abs'), 3)} | {_fmt(v.get('p90_abs'), 3)} | {_fmt(v.get('bias_median'), 3)} |")
        L.append("")
    L += ["## 3. Tuning methods on synthetic pianos (method-independent measures)", "",
          "dev = cents of f0 re ET (see report for code evidence).  `ref j:` = RMS distance to the stretched-ET curve implied "
          "by TRUE B for that octave type; `beat` = RMS mismatch (cents) between partial 2j of note m and partial j of m+12 "
          "computed from TRUE partials after applying the method; fifth = mean beat of partials 3:2 (Hz).", ""]
    for ds, t in S["tuning"].items():
        L += [f"### {ds}", "",
              "| method | s | A4 dev | smooth(d2) | ref 2:1 | ref 4:2 | ref 6:3 | oct beat 2:1 c | 4:2 c | 6:3 c | fifth Hz |", "|---|---|---|---|---|---|---|---|---|---|---|"]
        for meth, v in {**t["baselines"], **t["methods"]}.items():
            if v.get("failed"):
                L.append(f"| {meth} | FAILED | | | | | | | | | |")
                continue
            g = lambda k, f="rms", r="all": v.get(k, {}).get(r, {}).get(f)  # noqa: E731
            L.append(f"| {meth} | {_fmt(v.get('seconds'), 1)} | {_fmt(v.get('A4_dev'), 1)} | {_fmt(v.get('rms_second_diff'))} | "
                     f"{_fmt(g('ref2:1'))} | {_fmt(g('ref4:2'))} | {_fmt(g('ref6:3'))} | {_fmt(g('beat2:1', 'rms_cents'))} | "
                     f"{_fmt(g('beat4:2', 'rms_cents'))} | {_fmt(g('beat6:3', 'rms_cents'))} | {_fmt(g('fifth3:2', 'mean_beat_hz'), 3)} |")
        L.append("")
    if "synth_clean" in S["tuning"]:
        L += ["### synth_clean by register: RMS distance to the 4:2 reference (cents)", "", "| method | " + " | ".join(M.REGISTERS) + " |", "|---|" + "---|" * len(M.REGISTERS)]
        for meth, v in {**S["tuning"]["synth_clean"]["baselines"], **S["tuning"]["synth_clean"]["methods"]}.items():
            if v.get("failed"):
                continue
            L.append(f"| {meth} | " + " | ".join(_fmt(v.get("ref4:2", {}).get(r, {}).get("rms")) for r in M.REGISTERS) + " |")
        L.append("")
    L += ["## 4. Sensitivity of the recommended curve to detuning/noise", "",
          "RMS change (cents) of a method's curve versus its curve on the reference input (synth_clean, or unshifted Iowa); "
          "`mean` = mean shift (a method that follows the detuning has mean ~ the detuning).", ""]
    for fam, d in S["sensitivity"].items():
        if not d:
            continue
        variants = sorted({o for v in d.values() for o in v})
        L += [f"### {fam}", "", "| method | " + " | ".join(variants) + " |", "|---|" + "---|" * len(variants)]
        for meth, v in d.items():
            L.append(f"| {meth} | " + " | ".join(f"rms {_fmt(v[o]['rms'])} / mean {_fmt(v[o]['mean_shift'])}" if o in v else "-" for o in variants) + " |")
        L.append("")
    L += ["## 4b. CRI: MAT stage diagnostics (synthetic truth)", ""]
    for n, c in S.get("cri_mat", {}).items():
        L.append(f"- **{n}**: fallback to f0=ET in {c['fallback_to_ET_f0']}/{c['n']} notes {c['fallback_by_register']}; non-fallback median |f0 err| "
                 f"{_fmt(c['median_abs_f0_err_cents_nonfallback'])} c; B_mat/B_true median {c['B_mat/B_true median']:.2f} "
                 f"(p10-p90 {c['B_mat/B_true p10-p90'][0]:.2f}-{c['B_mat/B_true p10-p90'][1]:.2f}); {c['share_B_off_by_>2x']:.0%} of notes off by more than 2x")
    orc = {}
    for n in SYNTH_SETS:
        f = _tdir("cri") / f"oracle_cri_{n}.json"
        if f.exists():
            orc[n] = {int(k): v for k, v in json.loads(f.read_text())["deviations"].items()}
    if orc:
        L += ["", "### 4c. CRI with an ORACLE MAT stage (true f0 and B injected; `python -m evaluation.oracle_cri`)", "",
              "Separates the CRI sequential logic from MAT estimation error.  `A4 offset` = true f0 offset of A4 in that dataset.", "",
              "| dataset | A4 offset (c) | RMS vs ref 2:1 | 4:2 | 6:3 | mean shift vs oracle clean | rms change vs oracle clean |", "|---|---|---|---|---|---|---|"]
        for n, d in orc.items():
            tr = _truth(n)
            B = {m: t["B_true"] for m, t in tr.items()}
            ch = M.curve_change(d, orc["synth_clean"]) if "synth_clean" in orc else {}
            L.append(f"| {n} | {tr[69]['offset_cents']:.1f} | " + " | ".join(_fmt(M.curve_distance(d, M.reference_curve(B, j))["all"]["rms"], 1) for j in (1, 2, 3))
                     + f" | {_fmt(ch.get('mean_shift'), 1)} | {_fmt(ch.get('rms'), 1)} |")
        S["cri_oracle"] = {n: {str(k): v for k, v in d.items()} for n, d in orc.items()}
    L += ["", "## 5. Entropy seed spread", ""]
    for n, s in S["entropy_seeds"].items():
        L += [f"- **{n}**: seeds {s['seeds']}; mean per-key std {s['mean_per_key_std']:.2f} c, max {s['max_per_key_std']:.2f} c; "
              f"pairwise RMS between runs {s['pairwise_rms_min']:.2f}-{s['pairwise_rms_max']:.2f} c; runtimes {[round(x) for x in s['runtimes_s']]} s; "
              + "; ".join(f"{r}: {v['mean_std']:.2f}" for r, v in s["by_register"].items())]
    L += ["", "## 6. Real Iowa piano (no truth)", ""]
    for meth, v in S["iowa"]["methods"].items():
        L.append(f"- {meth}: {v['seconds']:.1f} s, A4 dev {_fmt(v['A4_dev'], 1)}, smoothness d2 {_fmt(v['rms_second_diff'])}, missing keys {len(v['missing'])}")
    L += ["", "Inter-method RMS difference (cents):", ""]
    for k, c in S["iowa"]["agreement"].items():
        L.append(f"- {k}: rms {c['rms']:.2f} (after mean removal {c['rms_after_mean_removed']:.2f})")
    L.append("")
    return "\n".join(L)


def _plots(S) -> None:
    try:
        import matplotlib
        matplotlib.use("Agg")
        import matplotlib.pyplot as plt
    except Exception:  # noqa: BLE001
        (RESULTS / "NO_PLOTS.txt").write_text("matplotlib is not installed in backend/venv; plots skipped (CSV/JSON/markdown are complete).\n")
        return
    for ds in ("synth_clean", "synth_detuned"):
        t = S["tuning"].get(ds)
        if not t:
            continue
        B = {m: x["B_true"] for m, x in _truth(ds).items()}
        fig, ax = plt.subplots(figsize=(10, 5))
        for j in (1, 2, 3):
            r = M.reference_curve(B, j)
            ax.plot(sorted(r), [r[m] for m in sorted(r)], "--", label=f"ref {2*j}:{j} (true B)")
        for meth, v in t["methods"].items():
            if "dev" in v:
                ax.plot([int(k) for k in v["dev"]], list(v["dev"].values()), label=meth)
        ax.set_xlabel("MIDI"); ax.set_ylabel("deviation of f0 re ET (cents)"); ax.legend(fontsize=7); ax.set_title(ds)
        fig.savefig(RESULTS / f"curves_{ds}.png", dpi=110); plt.close(fig)
