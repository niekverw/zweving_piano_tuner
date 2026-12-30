"""Evaluation of the two entropy methods from the calibrate cache (seed 42) plus extra seeds run here.

    cd backend
    venv/bin/python -m evaluation.entropy_eval [--seeds 42,1,2] [--spread-sets a,b] [--out FILE.md]

Tables: (1) entropy start -> final, accepted moves, trials, run time, keys at a limit, per method and set;
(2) the spread over seeds at selected keys (shows optimiser against chance); (3) the curve at selected keys next to
modelled_b / railsback_best; (4) beat rates per register (bass and mid, treble) like modelled_b_eval.
Needs `python -m evaluation.calibrate` to have run (nothing is measured here)."""
from __future__ import annotations

import argparse
import glob
import json
import sys
from pathlib import Path

import numpy as np

BACKEND = Path(__file__).resolve().parents[1]
if str(BACKEND) not in sys.path:
    sys.path.insert(0, str(BACKEND))

from . import datasets, run  # noqa: E402
from .modelled_b_eval import (REGISTERS, INTERVALS, beats, common_b, curves, inputs, load_set, md_table)  # noqa: E402
from .paths import SAMPLES  # noqa: E402
from engine.core import AnalysisEngine  # noqa: E402
from engine.b_select import select_b  # noqa: E402
from engine.profiles import default_settings  # noqa: E402

from engine.methods import ENTROPY_METHODS as ENT, result_file  # noqa: E402
REAL = ("session_9_keys-sustain", "session_5_cp70", "iowa")


def cached(settings, name, method, seed=42):
    p = run.tuning_dir(settings, method) / result_file(name, method, seed)
    return json.loads(p.read_text()) if p.exists() else None


def wavs_of(name):
    d = [p for p in glob.glob(str(SAMPLES / "sessions" / "*")) if name.endswith(Path(p).name)]
    if d:
        return datasets.wav_map(Path(d[0]))
    return {int(m): w for m, w in datasets.registry()[name]["wavs"].items()}


def key_list(devs):
    """Lowest key, A1, A2, A6, A7, highest key of those the methods returned (keys the set does not reach are dropped)."""
    lo, hi = min(devs), max(devs)
    return [lo] + [k for k in (33, 45, 93, 105) if lo < k < hi] + [hi]


def main():
    ap = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    ap.add_argument("--seeds", default="42,1,2")
    ap.add_argument("--spread-sets", default=",".join(REAL))
    ap.add_argument("--out")
    a = ap.parse_args()
    st = default_settings()
    eng = AnalysisEngine(st)
    names = [p.name[9:-5] for p in sorted(run.raw_dir(st).glob("analysis_*.json")) if not p.name[9:].startswith("iowa_")]
    out = [f"# Entropy methods (settings {st.hash()})", ""]
    t1, t2, t3, t4 = [], [], [], []
    for name in names:
        for meth in ENT:
            d = cached(st, name, meth)
            if d is None or "error" in d:
                t1.append([name, meth, "failed" if d else "not run", "", "", "", "", ""])
                continue
            i = d.get("info", {})
            t1.append([name, meth, f"{i.get('H_start', float('nan')):.4f} -> {i.get('H_final', float('nan')):.4f}", i.get("accepted"),
                       f"{i.get('accepted_key')}/{i.get('accepted_section')}", i.get("trials"), f"{d['seconds']:.1f}", len(d.get("at_limit", []))])
    out += ["## 1. Entropy start -> final, accepted moves (key / section), trials, run time (s, includes spectrum preparation), keys at a limit", "",
            md_table(["set", "method", "H start -> final", "accepted", "key/section", "trials", "seconds", "at limit"], t1), ""]
    seeds = [int(x) for x in a.seeds.split(",")]
    for name in a.spread_sets.split(","):
        ana = load_set(name, st)
        b_pfd, b_nmf, conf, dub = inputs(ana, st)
        wavs = {m: w for m, w in wavs_of(name).items() if m in ana}
        cents = {m: v.get("cents_deviation") for m, v in ana.items()}
        d0 = cached(st, name, 'entropy')
        keys = key_list({int(k) for k in d0['deviations']} if d0 and 'error' not in d0 else ana)
        t2.append([name, "MIDI key"] + [str(k) for k in keys])
        for meth in ENT:
            vals = {}
            for sd in seeds:
                d = cached(st, name, meth, sd) if sd == 42 else None
                if d is not None and "error" not in d:
                    dev = {int(k): v for k, v in d["deviations"].items()}
                else:
                    r = eng.optimize_tuning_from_paths(wavs, meth, f0_cents=cents, seed=sd, settings=st, doubtful=dub,
                                                       b_values=select_b(b_pfd, b_nmf, sorted(ana), st, "best", dub).values)
                    dev = r.deviations
                vals[sd] = dev
            row = [name, meth]
            for k in keys:
                v = [vals[sd].get(k) for sd in seeds if vals[sd].get(k) is not None]
                row.append(f"{np.mean(v):+.1f} (range {min(v):+.0f}..{max(v):+.0f})" if v else "-")
            t2.append(row)
        if name in REAL:
            t3.append([name, "MIDI key"] + [str(k) for k in keys])
            base = curves(inputs(ana, st), st, eng)
            for meth in ("railsback_best", "modelled_b"):
                t3.append([name, meth] + [f"{base[meth][k]:+.1f}" if k in base[meth] else "-" for k in keys])
            for meth in ENT:
                d = cached(st, name, meth)
                dev = {int(k): v for k, v in d["deviations"].items()} if d and "error" not in d else {}
                t3.append([name, meth] + [f"{dev[k]:+.1f}" if k in dev else "-" for k in keys])
            allc = dict(base)
            for meth in ENT:
                d = cached(st, name, meth)
                if d and "error" not in d:
                    allc[meth] = {int(k): v for k, v in d["deviations"].items()}
            for src, B in common_b(ana, st, name):
                for reg, (lo, hi) in REGISTERS.items():
                    for meth in ("railsback_best", "modelled_b") + ENT:
                        if meth not in allc:
                            continue
                        row = [name, reg, meth, src]
                        for label, (semis, p, q) in INTERVALS.items():
                            v = [beats(allc[meth], B, m, semis, p, q) for m in range(lo, hi + 1)]
                            v = [x for x in v if x is not None]
                            row.append(f"{np.median(v):.2f} / {np.percentile(v, 90):.2f}" if v else "-")
                        t4.append(row)
    out += [f"## 2. Spread over seeds {seeds}: mean (min..max) of the deviation at the lowest key, A1 (33), A2 (45), A6 (93), A7 (105), highest key where the set reaches them (cents; the MIDI row names the keys)", "",
            md_table(["set", "method", "key 1 (lowest)", "key 2", "key 3", "key 4", "key 5", "key 6 (highest)"], t2), ""]
    out += ["## 3. Curve at the same keys, seed 42 (cents re ET, A4 = 0)", "", md_table(["set", "method", "key 1 (lowest)", "key 2", "key 3", "key 4", "key 5", "key 6 (highest)"], t3), ""]
    out += ["## 4. Beat rates (beats/s, median / p90)", "", md_table(["set", "register", "method", "B used"] + list(INTERVALS), t4), ""]
    text = "\n".join(out)
    if a.out:
        Path(a.out).write_text(text)
    print(text)


if __name__ == "__main__":
    main()
