"""What a download of a piano is: its data as one JSON file, never its sound.  Every cents value in it is against A4 = 440,
whatever the piano's own pitch (`a4_hz`).  Imports nothing of the app, so that
evaluation/export_session.py can use `slug` without a database."""
import re

# of the piano; the rest of what the API says about it concerns who is asking, or the site
PIANO_FIELDS = ("name", "piano_make", "piano_model", "key_min", "key_max", "mic_notes", "a4_hz",
                "single_string_max", "double_string_max", "tune_to", "stretch", "created_at")


def slug(name: str) -> str:
    s = re.sub(r"[^A-Za-z0-9]+", "-", name).strip("-").lower()
    return s[:40] or "piano"


def document(piano: dict, takes: dict, analysis: list, curves: list) -> dict:
    """`takes`: MIDI note -> (recording id, status of its check); `analysis` and `curves` as the API gives them."""
    results = {a["recording_id"]: a for a in analysis}
    internal = ("id", "recording_id", "session_id")
    without = lambda d: {k: v for k, v in d.items() if k not in internal}  # noqa: E731
    return {"piano": {k: piano[k] for k in PIANO_FIELDS},
            "notes": [{"midi_note": note, "status": status,
                       "analysis": without(results[rid]) if rid in results else None}
                      for note, (rid, status) in sorted(takes.items())],
            "curves": [without(c) for c in curves]}
