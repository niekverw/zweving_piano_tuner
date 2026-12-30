"""Diagnostic: run the engine's CRI sequential stage with an ORACLE MAT stage (true f0 and B injected by wrapping
engine.cri.mat from outside, in this process only).  Separates "CRI logic" from "MAT estimation noise".

    cd backend && venv/bin/python -m evaluation.oracle_cri synth_clean synth_detuned
"""
from __future__ import annotations

import json
import sys
import time
from pathlib import Path

BACKEND = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(BACKEND))

from . import datasets  # noqa: E402
from .paths import SYNTH  # noqa: E402


def run(name: str, settings=None) -> dict:
    import engine.core as core
    from engine import cri
    from engine.profiles import default_settings
    from . import run as run_mod
    settings = settings or default_settings()
    truth = {int(k): v for k, v in json.loads((SYNTH / name.replace("synth_", "") / "truth.json").read_text()).items()}
    orig = cri.mat

    def oracle(mag, df, f0_init, B_init, cfg):           # f0_init is ET here (no f0_cents given): it tells which key it is
        t = min(truth.values(), key=lambda t: abs(t["f0_et_hz"] - f0_init))
        return t["f0_true_hz"], t["B_true"], 99

    cri.mat = oracle
    try:
        t0 = time.perf_counter()
        res, _ = core.AnalysisEngine(settings).optimize_tuning_from_paths_cri(datasets.wav_map(SYNTH / name.replace("synth_", "")), b_values=None)
        sec = time.perf_counter() - t0
    finally:
        cri.mat = orig
    out = {"deviations": {str(k): v for k, v in res.deviations.items()}, "seconds": sec}
    d = run_mod.tuning_dir(settings, "cri")           # next to the CRI result it is compared with (same settings)
    d.mkdir(parents=True, exist_ok=True)
    (d / f"oracle_cri_{name}.json").write_text(json.dumps(out))
    return out


if __name__ == "__main__":
    for n in sys.argv[1:] or ["synth_clean", "synth_detuned"]:
        run(n)
        print("done", n)
