"""Curves calculated on a piano that is not yours.  Kept in memory only: nothing about the piano changes.  They look
like stored runs, with a negative id, and are forgotten after an hour or a restart."""
import secrets
from datetime import datetime, timedelta

from sqlalchemy.orm import Session

from . import limits
from .models import TuningRun
from .runs import inputs_changed_since, profile_of
from .worker import compute_curve, limited

KEEP = 100                      # some 50 kB each
LIFETIME = timedelta(hours=1)
_runs: dict[int, TuningRun] = {}          # never added to a database session


def reset() -> None:
    _runs.clear()


def get(session_id: int, run_id: int) -> TuningRun | None:
    run = _runs.get(run_id)
    return run if run is not None and run.session_id == session_id else None


def existing(db: Session, session_id: int, algorithm: str, profile: str) -> TuningRun | None:
    """The same calculation, asked for before on the recordings as they are now (by anyone)."""
    for run in reversed(list(_runs.values())):
        if (run.session_id, run.algorithm, profile_of(run)) == (session_id, algorithm, profile):
            if run.status == "pending" or (run.status == "done" and not inputs_changed_since(db, session_id, run)):
                return run
    return None


def new(session_id: int, algorithm: str, provenance: dict) -> TuningRun:
    oldest = datetime.utcnow() - LIFETIME
    finished = [k for k, r in _runs.items() if r.status != "pending"]
    for key in [k for k in finished if _runs[k].created_at < oldest] + finished[:max(0, len(_runs) - KEEP + 1)]:
        _runs.pop(key, None)
    run = TuningRun(id=-1 - secrets.randbelow(2 ** 48), session_id=session_id, algorithm=algorithm, status="pending",
                    created_at=datetime.utcnow(), **provenance)
    _runs[run.id] = run
    return run


async def calculate(run: TuningRun, client: str):
    """After limits.reserve("curve", client).  A queue of its own: a user's runs never wait behind these."""
    try:
        result = await limited("trial", 1, compute_curve, run.session_id, run.algorithm, run.settings_json)
        for field, value in result.items():
            setattr(run, field, value)
    except Exception:
        run.status, run.error_message = "failed", "The calculation failed."
        raise
    finally:
        limits.release("curve", client)
