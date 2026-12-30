"""Evaluation of method `modelled_b` against railsback_best / railsback_pfd from the CACHED measurements.

    cd backend
    venv/bin/python -m evaluation.modelled_b_eval [--profile default] [--sets a,b] [--drops 20] [--out FILE.md]

Needs the analysis cache of `python -m evaluation.calibrate` (nothing is measured here, nothing is written but --out).
Four tables per run:
  1. distance to the method's OWN ideal (synthetic sets only): the curve from the measured B against the same method
     given the TRUE B of every note.  This isolates what the measurement (and, for modelled_b, the B model) costs.
     There is no truth for the curve itself: the right stretch is a matter of taste (Hinrichsen 2012), so a curve is
     never compared with another method's curve as if that were an error.
  2. robustness: re-solve with one note's B removed (random --drops notes per set, seed 0); change at the other keys.
  3. beat rates (beats/s) of the curve, per register, from ONE common B per set (true B for synthetic sets, the
     modelled B for real ones) so that the methods are judged on the same piano.
  4. the curve at selected keys (real sets).
"""
from __future__ import annotations

import argparse
import json
import math
import random
import sys
from pathlib import Path

import numpy as np

BACKEND = Path(__file__).resolve().parents[1]
if str(BACKEND) not in sys.path:
    sys.path.insert(0, str(BACKEND))

from . import run  # noqa: E402
from .paths import SYNTH  # noqa: E402
from engine.core import AnalysisEngine  # noqa: E402
from engine.modelled_b import optimize_tuning_modelled_b  # noqa: E402
from engine.profiles import default_settings  # noqa: E402
from engine.settings import b_plausible  # noqa: E402
from engine.zweving_curve import fit_b_model, model_b, stretch_curve  # noqa: E402

METHODS = ("railsback_best", "railsback_pfd", "modelled_b")
REGISTERS = {"bass 21-47": (21, 47), "mid 48-83": (48, 83), "treble 84-108": (84, 108)}
KEYS_SHOWN = ("lowest", 33, 45, 93, 105, "highest")          # lowest, A1, A2, A6, A7, highest recorded
INTERVALS = {"octave 2:1": (12, 2, 1), "octave 4:2": (12, 4, 2), "double octave 4:1": (24, 4, 1), "fifth 3:2": (7, 3, 2)}


def load_set(name: str, settings):
    pa = run.raw_dir(settings) / f"analysis_{name}.json"
    ana = {int(k): v for k, v in json.loads(pa.read_text()).items() if k not in ("code_version", "cache_key") and "error" not in v}
    return ana


def inputs(ana: dict, settings):
    hi_n = settings.measurement.fit_b_high_confidence_partials
    b_pfd = {m: v.get("B") for m, v in ana.items()}
    b_nmf = {m: v.get("B_joint") for m, v in ana.items()}
    conf = {m: ("low" if (not v.get("b_pfd_converged") and (v.get("n_partials") or 0) < hi_n) else "high") for m, v in ana.items() if v.get("B")}
    doubtful = {m: "suspect" for m, v in ana.items() if v.get("suspect")}
    return b_pfd, b_nmf, conf, doubtful


def curves(ana_or_inputs, settings, eng, drop=None, true_b=None):
    """{method: deviations}; drop = a note whose B is removed; true_b = use these B for both estimators (ideal)."""
    b_pfd, b_nmf, conf, doubtful = ana_or_inputs
    if drop is not None:
        b_pfd, b_nmf = {**b_pfd, drop: None}, {**b_nmf, drop: None}
    if true_b is not None:
        b_pfd, b_nmf, doubtful = dict(true_b), dict(true_b), {}
        conf = {m: "high" for m in true_b}
    paths = {m: "x" for m in sorted(set(b_pfd) | set(b_nmf))}
    out = {}
    for alg in ("railsback_best", "railsback_pfd"):
        out[alg] = eng.optimize_tuning_from_paths_railsback(paths, alg, b_pfd, b_nmf, b_confidence=conf, settings=settings,
                                                            doubtful=doubtful).deviations
    out["modelled_b"] = optimize_tuning_modelled_b(paths, b_pfd, b_nmf, conf, settings, doubtful).deviations
    return out


def common_b(ana: dict, settings, name: str):
    """The B per key the beat tables are judged with: [(label, {midi: B})].  Synthetic: the true B.  Real sets: (a) the
    note's own measured B where it is valid and not doubtful, the modelled B elsewhere (favours Railsback, which was
    solved from those very numbers); (b) the modelled B everywhere (favours modelled_b).  The truth lies between."""
    t = SYNTH / name.replace("synth_", "") / "truth.json"
    if name.startswith("synth_") and t.exists():
        return [("true B", {int(m): v["B_true"] for m, v in json.loads(t.read_text()).items()})]
    b_pfd, b_nmf, conf, doubtful = inputs(ana, settings)
    ok = {m: b_pfd[m] for m in b_pfd if b_pfd[m] and m not in doubtful and b_plausible(b_pfd[m], m, settings.measurement, settings.tuning)}
    fit = fit_b_model(ok, conf, settings.modelled_b, settings.measurement.young)
    mod = {m: float(model_b(fit.params, m)) for m in range(21, 109)}
    return [("own B where measured", {**mod, **ok}), ("modelled B", mod)]


def beats(dev: dict, B: dict, m: int, semis: int, p: int, q: int):
    u = m + semis
    if m not in dev or u not in dev or m not in B or u not in B:
        return None
    fl = 440.0 * 2 ** ((m - 69) / 12) * 2 ** (dev[m] / 1200)
    fu = 440.0 * 2 ** ((u - 69) / 12) * 2 ** (dev[u] / 1200)
    a = p * fl * math.sqrt(1 + B[m] * p * p)
    b = q * fu * math.sqrt(1 + B[u] * q * q)
    return abs(a - b)


def md_table(head, rows):
    return "\n".join(["| " + " | ".join(head) + " |", "|" + "---|" * len(head)] + ["| " + " | ".join(str(c) for c in r) + " |" for r in rows])


def main():
    ap = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    ap.add_argument("--profile", default="default")
    ap.add_argument("--sets")
    ap.add_argument("--drops", type=int, default=20)
    ap.add_argument("--out")
    a = ap.parse_args()
    from engine.profiles import load_profile
    settings = load_profile(a.profile).settings if a.profile != "default" else default_settings()
    eng = AnalysisEngine(settings)
    names = a.sets.split(",") if a.sets else [p.name[9:-5] for p in sorted(run.raw_dir(settings).glob("analysis_*.json"))]
    names = [n for n in names if not n.startswith("iowa_")]
    out = [f"# modelled_b evaluation (profile {a.profile}, settings {settings.hash()})", ""]
    t_true, t_rob, t_beat, t_key, t_model = [], [], [], [], []
    for name in names:
        ana = load_set(name, settings)
        inp = inputs(ana, settings)
        base = curves(inp, settings, eng)
        highest = max(ana)
        # 0. the B model itself
        b_pfd, b_nmf, conf, doubtful = inp
        fitnotes = {m: v for m, v in b_pfd.items() if v and m not in doubtful and b_plausible(v, m, settings.measurement, settings.tuning)}
        fit = fit_b_model(fitnotes, conf, settings.modelled_b, settings.measurement.young)
        an = [m for m, v in fit.per_note.items() if v["anomaly"]]
        bi = fit.break_info
        t_model.append([name, fit.n_fit, f"{fit.scale_ln:.2f} (x{math.exp(fit.scale_ln):.2f})", f"{fit.anomaly_threshold_ln:.2f} (x{math.exp(fit.anomaly_threshold_ln):.2f})",
                        an or "-", (f"{bi['best_midi']} (step {bi['delta_ln']:+.2f}, gain {bi['relative_gain']:.0%}) " + ("ACCEPTED" if bi["accepted"] else "not accepted")) if bi.get("tested") else "-"])
        # 1. distance to own ideal (synthetic)
        tpath = SYNTH / name.replace("synth_", "") / "truth.json"
        if name.startswith("synth_") and tpath.exists():
            truth = {int(m): v["B_true"] for m, v in json.loads(tpath.read_text()).items()}
            ideal = curves(inp, settings, eng, true_b=truth)
            # modelled_b's own ideal is the stretch from the TRUE per-key B (no model in between), so the cost of the
            # smooth B model is part of its distance
            full = stretch_curve(lambda k: truth[k], settings.modelled_b)
            ideal["modelled_b"] = {m: full[m] for m in base["modelled_b"] if m in full}
            for meth in METHODS:
                d = np.array([base[meth][m] - ideal[meth][m] for m in base[meth] if m in ideal[meth]])
                t_true.append([name, meth, f"{np.sqrt(np.mean(d**2)):.2f}", f"{np.percentile(abs(d), 90):.2f}", f"{abs(d).max():.2f}"])
            # how well does the smooth model describe the TRUE B (model misfit)
            ft = fit_b_model(truth, {m: "high" for m in truth}, settings.modelled_b, settings.measurement.young)
            r = np.array([v["resid_ln"] for v in ft.per_note.values()])
            t_true.append([name, "B model vs true B (ln)", f"{np.sqrt(np.mean(r**2)):.3f}", f"{np.percentile(abs(r), 90):.3f}", f"{abs(r).max():.3f}"])
        # 2. robustness
        cand = sorted(m for m in ana if b_pfd.get(m) or b_nmf.get(m))
        for meth in METHODS:
            med, mx, top = [], [], []
            for m in random.Random(0).sample(cand, min(a.drops, len(cand))):
                alt = curves(inp, settings, eng, drop=m)[meth]
                ch = [abs(alt[k] - base[meth][k]) for k in base[meth] if k != m and k in alt]
                med.append(np.median(ch)); mx.append(max(ch))
                top.append(abs(alt[highest] - base[meth][highest]) if highest in alt and highest in base[meth] and highest != m else 0.0)
            t_rob.append([name, meth, f"{np.median(med):.2f}", f"{max(mx):.2f}", f"{np.median(top):.2f}", f"{max(top):.2f}"])
        # 3. beat rates
        for src, B in common_b(ana, settings, name):
            for reg, (lo, hi) in REGISTERS.items():
                for meth in METHODS:
                    row = [name, reg, meth, src]
                    for label, (semis, p, q) in INTERVALS.items():
                        v = [beats(base[meth], B, m, semis, p, q) for m in range(lo, hi + 1)]
                        v = [x for x in v if x is not None]
                        row.append(f"{np.median(v):.2f} / {np.percentile(v, 90):.2f}" if v else "-")
                    t_beat.append(row)
        # 4. selected keys (real sets)
        if name.startswith(("session_", "iowa")):
            lowest = min(ana)
            for meth in METHODS + ("railsback_nmf",):
                dev = base[meth] if meth in base else eng.optimize_tuning_from_paths_railsback({m: "x" for m in ana}, meth, b_pfd, b_nmf, b_confidence=conf, settings=settings, doubtful=doubtful).deviations
                t_key.append([name, meth] + [f"{dev[k]:+.1f}" if (k := (lowest if s == 'lowest' else highest if s == 'highest' else s)) in dev else "-" for s in KEYS_SHOWN])
    out += ["## B model fit (per set)", "", md_table(["set", "notes fitted", "robust scale in ln B", "anomaly threshold in ln B", "reliable notes off the model", "wound/plain break"], t_model), ""]
    out += ["## 1. Distance to the method's own ideal (curve from measured B vs curve from true B), cents", "", md_table(["set", "method", "rms", "p90", "max"], t_true), ""]
    out += [f"## 2. Robustness: drop one note's B ({a.drops} random notes per set), change at the other keys, cents", "",
            md_table(["set", "method", "median of median change", "max change anywhere", "median change at highest note", "max at highest note"], t_rob), ""]
    out += ["## 3. Beat rates, beats/s, median / p90 over the keys of the register", "",
            md_table(["set", "register", "method", "B used"] + list(INTERVALS), t_beat), ""]
    out += ["## 4. Curve at selected keys, cents re ET (A4 = 0)", "", md_table(["set", "method", "lowest", "A1", "A2", "A6", "A7", "highest"], t_key), ""]
    text = "\n".join(out)
    if a.out:
        Path(a.out).write_text(text)
    print(text)


if __name__ == "__main__":
    main()
