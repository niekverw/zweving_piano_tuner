"""Per-note account of one tuning run: which notes fed the curve, which were left out and why.

`note_provenance(result, midis, doubtful)` returns {midi: {...}} with
    status      "used"          the note's own measurement entered the curve
                "excluded"      left out on purpose (doubtful recording, or its pitch/B could not be used); no own value
                                feeds the curve.  A curve value may still exist (Railsback interpolates it).
                "model_only"    modelled_b: no own B (or no recording at all: MB-13), the value comes from the model of B alone
                "not_measured"  beyond what the method can know, no value (has_deviation false): past the last octave
                                equation (Railsback) or far below the lowest known B (modelled_b)
                "filled"        value interpolated between other notes (no equation of its own)
                "extrapolated"  value continued beyond the last equation (Railsback above/below the octave equations)
    reasons     why it was left out, or what else to know (may be empty)
    has_deviation  true if the curve has a value for this key
    doubtful    present when the recording was flagged suspect: the quality reasons (also when it was NOT excluded,
                e.g. CRI, or exclude_doubtful switched off)
    low_confidence / at_limit   present (true) when applicable
Statuses are mutually exclusive; "excluded" wins over "extrapolated" over "filled" over "used".

A reason is {"code": ..., <values>}, made with `reason(...)` and stored as it is.  `reason_text` is the only place that
turns one into words, so a sentence can change at any time, also for stored runs.  Stored runs need every code and value name used here.
"""
from __future__ import annotations

import math

NOTES_KEY = "_notes"                                       # where the account sits in the stored per-note JSON


def format_b(B: float) -> str:
    """B in plain figures: three significant digits, never an exponent (0.000304)."""
    if B == 0:
        return "0"
    rounded = float(f"{B:.2e}")
    return f"{rounded:.{max(0, 2 - math.floor(math.log10(abs(rounded))))}f}"


def _implausible_b(r: dict) -> str:
    return "stiffness (B) hardly possible, so not used (" + ", ".join(f"{s.upper()} {format_b(v)}" for s, v in r["values"].items()) + ")"


# code -> the words for it: a format string or a function of the reason.  Why a note was left out, or what else to know.
_TEXTS = {
    "doubtful_recording": "doubtful recording",            # the quality reasons are in `doubtful`
    "beyond_data": "outside the octaves in which the stiffness of both notes is known",
    "below_stiffness": "more than {keys} keys below the lowest note with a usable stiffness",
    "after_hole": "more than {keys} keys past the last note with an octave to match",
    "no_octave_equation": "no stiffness for this note or the one an octave away",
    "low_confidence_b": "based on an uncertain stiffness ({min_partials}-{max_partials} partials)",
    "no_own_b": "no stiffness of its own",
    "not_recorded": "not recorded",
    "own_b_implausible": _implausible_b,                   # values: {estimator: refused B}
    "own_b_outlier": lambda r: (f"stiffness (B) {format_b(r['B'])} not used: {r['ratio']:.1f} times what its neighbors suggest "
                                f"({format_b(r['neighbours_B'])})"),
    "b_anomaly": "measured well, but its stiffness is {ratio:.2f} times this piano's line (limit {limit:.2f} times apart): the string may really differ",
    "pitch_not_measured": lambda r: "the program found no usable pitch" if r.get("by_program") else "pitch not measured",
    "no_octave_partner": "no other usable note of this name",
    "not_agreed": "no three searches agreed",
    "search_limit": "ended at a search limit",
    "tolerance_edge": "ended at the edge of its range",
    "from_partials": "not searched: tuned 2:1 to the note an octave lower",
    "no_reference_key": "no tuned key to compare it with",
    "intervals_disagree": "its intervals disagree by {cents:.0f} cents",
    "partials_not_found": "partials 1 and 2 not found",
    "mat_b_implausible": lambda r: f"measured stiffness (B) hardly possible ({format_b(r['B'])})",
    "stored_b_used": "uses the stiffness measured earlier",
    "no_b_available": "no stiffness measured earlier",
    "no_result": "no result",
}
REASON_CODES = (*_TEXTS, "other")


def reason(code: str, **values) -> dict:
    if code not in _TEXTS:
        raise KeyError(code)
    return {"code": code, **values}


def reason_text(r: dict) -> str:
    text = _TEXTS[r["code"]]
    return text(r) if callable(text) else text.format(**r)


def stored_reasons(note: dict) -> list[tuple[str, str]]:
    """[(code, words)] of a stored account.  A run from before reasons had a code: its text as it is, with code "other"."""
    if "reasons" in note:
        return [(r["code"], reason_text(r)) for r in note["reasons"]]
    return [("other", note["reason"])] if note.get("reason") else []


def note_provenance(result, midis, doubtful: dict[int, str] | None = None) -> dict[int, dict]:
    doubtful = doubtful or {}
    excluded = set(getattr(result, "excluded", []) or [])
    extrapolated = set((getattr(result, "info", {}) or {}).get("extrapolated", []) or [])
    filled = set(getattr(result, "filled", []) or [])
    model_only = set((getattr(result, "info", {}) or {}).get("model_only", []) or [])
    per_note = (getattr(result, "info", {}) or {}).get("per_note", {}) or {}
    model_b = (getattr(result, "info", {}) or {}).get("model_B", {}) or {}      # modelled_b: the model at every key
    low = set((getattr(result, "info", {}) or {}).get("low_confidence", []) or [])
    at_limit = set(getattr(result, "at_limit", []) or [])
    out: dict[int, dict] = {}
    for m in sorted(midis):
        has = m in result.deviations
        reasons = (result.notes or {}).get(m, [])
        if m in extrapolated and not has:
            status = "not_measured"
            reasons = reasons or [reason("beyond_data")]
        elif m in excluded or not has:
            status = "excluded"
            reasons = reasons or [reason("no_result")]
        elif m in model_only:
            status = "model_only"
        elif m in extrapolated:
            status = "extrapolated"
        elif m in filled:
            status = "filled"
        else:
            status = "used"
        d = {"status": status, "reasons": reasons, "has_deviation": has}
        if m in doubtful:
            d["doubtful"] = doubtful[m] or "flagged suspect"
        if m in per_note:                       # modelled_b: the note's own B, the model's B and the residual
            d.update({"B": per_note[m]["B"], "model_B": per_note[m]["B_model"], "b_resid_ln": per_note[m]["resid_ln"],
                      "b_anomaly": per_note[m]["anomaly"]})
        elif m in model_b:                      # no B of its own: the model's alone, which the live meter needs
            d["model_B"] = model_b[m]
        if m in low:
            d["low_confidence"] = True
        if m in at_limit:
            d["at_limit"] = True
        out[m] = d
    return out
