"""Copy a real session out of the running app into a folder the calibrate command can use.

    cd backend
    venv/bin/python -m evaluation.export_session --list                          # sessions the app has
    venv/bin/python -m evaluation.export_session --session 3 [--out DIR] [--base-url http://localhost:5180]

Only HTTP GET requests are made (the app is never changed).  The result is
    <out>/<id>_<name>/session.json     session metadata, the recordings, and what the app stored for them
                                       (analysis results, finished tuning runs) at the time of the export
    <out>/<id>_<name>/note_NNN.flac    one FLAC per recorded note (the same bytes the app holds)
The default --out is data/samples/sessions (or $PIANO_SESSIONS_DIR), where `python -m evaluation.calibrate` looks.
After exporting, tag the new set `session_<id>_<name>` as calibration or holdout in evaluation/calibration_sets.json.
"""
from __future__ import annotations

import argparse
import hashlib
import json
import os
import sys
from pathlib import Path

BACKEND = Path(__file__).resolve().parents[1]
if str(BACKEND) not in sys.path:
    sys.path.insert(0, str(BACKEND))

from app.download import slug  # noqa: E402
from .paths import SAMPLES  # noqa: E402


class ExportError(RuntimeError):
    pass


def note_file(midi_note: int, extension: str) -> str:
    return f"note_{midi_note:03d}.{extension}"


def _get(client, path: str):
    r = client.get(path)
    if r.status_code != 200:
        raise ExportError(f"GET {path} -> HTTP {r.status_code}: {r.text[:200]}")
    return r


def list_sessions(client) -> list[dict]:
    return _get(client, "/api/sessions/").json()


def export_session(client, session_id: int, out_root: Path) -> Path:
    """Export one session through `client` (anything with .get(path): an httpx.Client with a base_url, or a
    FastAPI TestClient).  Returns the folder written."""
    session = _get(client, f"/api/sessions/{session_id}").json()
    recordings = _get(client, f"/api/{session_id}/recordings").json()
    stored = _get(client, f"/api/sessions/{session_id}/download").json()     # in full; the lists leave out what the app does not show
    folder = out_root / f"{session_id}_{slug(session['name'])}"
    folder.mkdir(parents=True, exist_ok=True)
    exported, skipped = [], []
    for rec in recordings:
        note = rec["midi_note"]
        r = client.get(f"/api/{session_id}/recordings/wav/{note}")
        if r.status_code != 200 or not r.content:
            skipped.append({"midi_note": note, "status": rec["status"], "reason": f"no WAV (HTTP {r.status_code})"})
            continue
        (folder / note_file(note, "flac")).write_bytes(r.content)
        (folder / note_file(note, "wav")).unlink(missing_ok=True)     # an export from before the app stored FLAC
        exported.append({"midi_note": note, "status": rec["status"], "sha256": hashlib.sha256(r.content).hexdigest()[:16],
                         "bytes": len(r.content)})
    meta = {"exported_from": str(getattr(client, "base_url", "test client")), "stored_tuning_runs": stored["curves"],
            "session": session, "recordings": exported, "skipped": skipped,
            "stored_analysis_results": [{"midi_note": n["midi_note"], **n["analysis"]} for n in stored["notes"] if n["analysis"]]}
    (folder / "session.json").write_text(json.dumps(meta, indent=1, default=str))
    return folder


def main() -> None:
    import httpx
    ap = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    ap.add_argument("--base-url", default=os.environ.get("PIANO_API_URL", "http://localhost:5180"))
    ap.add_argument("--session", type=int)
    ap.add_argument("--list", action="store_true")
    ap.add_argument("--out", help="output root (default data/samples/sessions)")
    a = ap.parse_args()
    out = Path(a.out or os.environ.get("PIANO_SESSIONS_DIR") or SAMPLES / "sessions")
    with httpx.Client(base_url=a.base_url, timeout=60.0) as client:
        if a.list or a.session is None:
            for s in list_sessions(client):
                print(f"{s['id']:>4}  {s['name']}  ({s.get('recorded_count')} recorded)")
            return
        folder = export_session(client, a.session, out)
    print("wrote", folder)


if __name__ == "__main__":
    main()
