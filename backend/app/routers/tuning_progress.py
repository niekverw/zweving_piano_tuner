"""Which strings of a piano have been tuned (guided tuning).

Marks are never changed by anything but these routes and deleting the piano.  Re-recording, clearing recordings, a
new target and new string borders all keep them; the client decides what still counts:
* a string the note no longer has (borders changed) or a note outside the piano's keys (range changed) is not counted;
* against a new target, the error of a mark is  cents + old target_cents - new target_cents.
"""
from datetime import datetime
from typing import List

from fastapi import APIRouter, Depends, HTTPException, Path
from sqlalchemy.dialects import postgresql, sqlite
from sqlalchemy.orm import Session

from ..database import get_db
from ..models import PianoSession, StringTuning
from ..schemas import (KEY_HIGH, KEY_LOW, DetailResponse, StringName, StringTuningResponse, StringTuningUpdate)

router = APIRouter()

MidiNote = Path(ge=KEY_LOW, le=KEY_HIGH)


def _piano(db: Session, session_id: int) -> PianoSession:
    piano = db.get(PianoSession, session_id)
    if piano is None:
        raise HTTPException(status_code=404, detail="Session not found")
    return piano


def _marks(db: Session, session_id: int, **where):
    return db.query(StringTuning).filter_by(session_id=session_id, **where)


@router.get("/{session_id}/tuning-progress", response_model=List[StringTuningResponse])
def list_tuning_progress(session_id: int, db: Session = Depends(get_db, scope="function")):
    _piano(db, session_id)
    return _marks(db, session_id).order_by(StringTuning.midi_note, StringTuning.string).all()


@router.put("/{session_id}/tuning-progress/{midi_note}/{string}", response_model=StringTuningResponse)
def mark_string(session_id: int, string: StringName, data: StringTuningUpdate, midi_note: int = MidiNote,
                db: Session = Depends(get_db, scope="function")):
    piano = _piano(db, session_id)
    if not piano.key_min <= midi_note <= piano.key_max:
        raise HTTPException(status_code=422, detail=f"midi_note must be between {piano.key_min} and {piano.key_max} on this piano")
    key = {"session_id": session_id, "midi_note": midi_note, "string": string}
    values = {**data.model_dump(), "tuned_at": datetime.utcnow()}
    # one atomic statement: two quick saves of a string cannot collide on the unique constraint
    insert = (sqlite if db.get_bind().dialect.name == "sqlite" else postgresql).insert
    db.execute(insert(StringTuning).values(**key, **values).on_conflict_do_update(index_elements=list(key), set_=values))
    db.commit()
    return _marks(db, **key).one()


@router.delete("/{session_id}/tuning-progress/{midi_note}/{string}", response_model=DetailResponse)
def unmark_string(session_id: int, string: StringName, midi_note: int = MidiNote,
                  db: Session = Depends(get_db, scope="function")):
    _piano(db, session_id)
    if not _marks(db, session_id, midi_note=midi_note, string=string).delete():
        raise HTTPException(status_code=404, detail="This string is not marked")
    db.commit()
    return {"detail": "Mark removed"}


@router.delete("/{session_id}/tuning-progress", response_model=DetailResponse)
def clear_tuning_progress(session_id: int, db: Session = Depends(get_db, scope="function")):
    """Start over.  The client asks for confirmation first."""
    _piano(db, session_id)
    _marks(db, session_id).delete()
    db.commit()
    return {"detail": "Tuning progress cleared"}
