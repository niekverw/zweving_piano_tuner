from sqlalchemy.orm import Session

from . import storage
from .models import Recording, AnalysisResult, TuningRun

RECORDING_MESSAGE = "A server restart interrupted the analysis. Run it again."
RUN_MESSAGE = "A server restart interrupted this run. Start it again."


def recover_interrupted_work(db: Session) -> dict:
    """Mark work lost in a restart (background tasks are in-memory) as suspect/failed."""
    recordings = (
        db.query(Recording).filter(Recording.status.in_(["analyzing", "recorded"])).all()
    )
    for rec in recordings:
        rec.status = "suspect"
        if rec.analysis_result is not None:
            rec.analysis_result.error_message = RECORDING_MESSAGE
        else:
            db.add(AnalysisResult(recording_id=rec.id, error_message=RECORDING_MESSAGE))
    runs = db.query(TuningRun).filter(TuningRun.status.in_(["pending", "running"])).all()
    for run in runs:
        run.status = "failed"
        run.error_message = RUN_MESSAGE
    db.commit()
    return {"recordings": len(recordings), "tuning_runs": len(runs)}


def drop_leftover_takes(db: Session) -> None:
    """Files of takes that a stopped server, or a failed save, left beside the note's own."""
    kept: dict = {}
    for session_id, midi_note, path in db.query(Recording.session_id, Recording.midi_note, Recording.wav_path):
        if path:
            kept.setdefault((session_id, midi_note), []).append(path)
    for (session_id, midi_note), paths in kept.items():
        storage.drop_other_takes(session_id, midi_note, paths)
