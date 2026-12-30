"""Method `modelled_b` in the app.  The method itself is engine/zweving_curve.py, which knows nothing of the app; here is
what the app adds: which B of a note it uses (b_select.py), doubtful recordings, and the account of every note."""
from __future__ import annotations

import math

from .b_select import b_reasons, select_b
from .models import TuningResult
from .settings import DEFAULT_SETTINGS
from .tuning_report import reason
from .zweving_curve import ANCHOR, model_b, zweving_curve


def optimize_tuning_modelled_b(wav_paths: dict[int, str], b_pfd: dict, b_nmf: dict, b_confidence: dict | None = None,
                               settings=None, doubtful: dict[int, str] | None = None, keys=None) -> TuningResult:
    """Engine entry point (like optimize_tuning_from_paths_railsback: stored B, no WAV analysis).  B per note is chosen as
    in railsback_best (RB-04); doubtful notes (settings.tuning.exclude_doubtful) are left out of the fit but still get the
    value of their key, unless that is a guess (MB-11).  `keys`: those of the piano; the ones without a recording get the
    value of the line too (MB-13).  None: only the recorded keys."""
    st = settings or DEFAULT_SETTINGS
    cfg = st.modelled_b
    midis = sorted(wav_paths)
    excluded = [m for m in midis if st.tuning.exclude_doubtful and m in (doubtful or {})]
    sel = select_b(b_pfd, b_nmf, midis, st, "best", doubtful)
    curve = zweving_curve(sel.values, b_confidence or {}, cfg, st.measurement.young)
    f = curve.fit
    used, model_only, beyond, notes = [], [], [], {}
    piano = sorted({*midis, *(keys or ())})
    for m in piano:
        why, refused = [], b_reasons(sel, m) if m in wav_paths else [reason("not_recorded")]
        if m in curve.no_value:
            beyond.append(m)
            why = [reason("below_stiffness", keys=cfg.bass_reach_keys)] + refused
        if m in excluded:
            why = [reason("doubtful_recording")] + why
        elif m in curve.cents and m not in f.per_note:
            model_only.append(m)
            why = refused or [reason("no_own_b")]             # the refused B says why there is none
        elif m in curve.cents:
            used.append(m)
            if f.per_note[m]["anomaly"]:
                why = [reason("b_anomaly", ratio=math.exp(f.per_note[m]["resid_ln"]), limit=math.exp(f.anomaly_threshold_ln))] + refused
        if why:
            notes[m] = why
    deviations = {m: curve.cents[m] for m in piano if m in curve.cents}
    return TuningResult(algorithm="modelled_b", deviations=deviations, used=used, excluded=excluded, notes=notes,
                        info={"model_only": model_only, "extrapolated": beyond, "anchor": ANCHOR, "b_model": f.params,
                              "model_B": {m: float(model_b(f.params, m)) for m in deviations}, "b_scale_ln": f.scale_ln,
                              "anomaly_threshold_ln": f.anomaly_threshold_ln, "break": f.break_info, "n_fit": f.n_fit,
                              "prior_dominated": f.prior_dominated, "stretch": cfg.stretch, "rejected_b": sel.rejected,
                              "outlier_b": {k: v[0] for k, v in sel.outliers.items()}, "per_note": f.per_note})
