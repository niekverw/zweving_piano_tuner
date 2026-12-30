import json

from fastapi import APIRouter, Depends, HTTPException, Response
from sqlalchemy.orm import Session
from typing import List

from .. import limits
from ..access import current_user, is_mine, visible
from ..database import get_db
from ..download import document, slug
from ..models import PianoSession, Recording, TuningRun, User
from ..progress import Progress, overviews_of, progress_of
from ..schemas import SessionCreate, SessionUpdate, SessionResponse, SessionListItem, DetailResponse, check_key_range, check_string_borders
from ..storage import delete_session_files, takes_lock
from .analysis import stored_curves, stored_results

router = APIRouter()


def _response(piano: PianoSession, progress: Progress, user: User | None, username: str | None) -> SessionResponse:
    resp = SessionResponse.model_validate(piano)
    resp.recorded_count, resp.suspect_count = progress.recorded, progress.suspect
    resp.last_activity_at = progress.last_activity
    resp.mine, resp.username = is_mine(piano, user), username
    return resp


def _one(db: Session, piano: PianoSession, user: User | None) -> SessionResponse:
    username = db.query(User.username).filter(User.id == piano.user_id).scalar() if piano.user_id else None
    return _response(piano, progress_of(db, piano.id).get(piano.id, Progress()), user, username)


@router.post("/", response_model=SessionResponse)
def create_session(data: SessionCreate, db: Session = Depends(get_db, scope="function"),
                   user: User = Depends(current_user)):
    limits.check_new_piano(db, user.id)
    session = PianoSession(
        user_id=user.id,
        name=data.name,
        piano_make=data.piano_make,
        piano_model=data.piano_model,
        key_min=data.key_min,
        key_max=data.key_max,
        mic_notes=data.mic_notes,
        a4_hz=data.a4_hz,
        single_string_max=data.single_string_max,
        double_string_max=data.double_string_max,
        private=data.private,
    )
    db.add(session)
    db.commit()
    db.refresh(session)
    return _one(db, session, user)


@router.get("/", response_model=List[SessionListItem])
def list_sessions(db: Session = Depends(get_db, scope="function"), user: User | None = Depends(current_user)):
    progress, overviews = progress_of(db), overviews_of(db)
    pianos = db.query(PianoSession, User.username).outerjoin(User, User.id == PianoSession.user_id)
    pianos = pianos.filter(visible(user))
    return [SessionListItem(**dict(_response(s, progress.get(s.id, Progress()), user, name)), overview=overviews[s.id])
            for s, name in pianos.order_by(PianoSession.created_at.desc())]


@router.get("/{session_id}", response_model=SessionResponse)
def get_session(session_id: int, db: Session = Depends(get_db, scope="function"),
                user: User | None = Depends(current_user)):
    session = db.query(PianoSession).filter(PianoSession.id == session_id).first()
    if session is None:
        raise HTTPException(status_code=404, detail="Session not found")
    return _one(db, session, user)


@router.get("/{session_id}/download", response_class=Response,
            responses={200: {"content": {"application/json": {}}}})
def download_session(session_id: int, db: Session = Depends(get_db, scope="function")):
    """The piano's data as a JSON file: what was measured on each note and the curves.  No sound (app/download.py)."""
    piano = db.get(PianoSession, session_id)
    if piano is None:
        raise HTTPException(status_code=404, detail="Session not found")
    takes = {r.midi_note: (r.id, r.status) for r in piano.recordings}
    data = document(_one(db, piano, None).model_dump(mode="json"), takes, stored_results(db, session_id),
                    stored_curves(db, piano))
    name = f"piano-{session_id}-{slug(piano.name)}.json"
    return Response(json.dumps(data, indent=1), media_type="application/json",
                    headers={"Content-Disposition": f'attachment; filename="{name}"'})


@router.patch("/{session_id}", response_model=SessionResponse)
def update_session(session_id: int, data: SessionUpdate, db: Session = Depends(get_db, scope="function"),
                   user: User = Depends(current_user)):
    session = db.query(PianoSession).filter(PianoSession.id == session_id).first()
    if session is None:
        raise HTTPException(status_code=404, detail="Session not found")
    changes = data.model_dump(exclude_unset=True)
    key_min, key_max = changes.get("key_min", session.key_min), changes.get("key_max", session.key_max)
    try:
        check_key_range(key_min, key_max)
        # Only when a border is being saved.  The app sends borders that fit along with other keys; here a change of
        # the key range alone never rewrites them, and the client treats borders that do not fit as unconfirmed.
        if {"single_string_max", "double_string_max"} & changes.keys():
            check_string_borders(changes.get("single_string_max", session.single_string_max),
                                 changes.get("double_string_max", session.double_string_max), key_min, key_max)
    except ValueError as e:
        raise HTTPException(status_code=422, detail=str(e))
    for field, value in changes.items():
        setattr(session, field, value)
    db.commit()
    db.refresh(session)
    return _one(db, session, user)


@router.delete("/{session_id}/recordings", response_model=DetailResponse)
def reset_session_recordings(session_id: int, db: Session = Depends(get_db, scope="function")):
    session = db.query(PianoSession).filter(PianoSession.id == session_id).first()
    if session is None:
        raise HTTPException(status_code=404, detail="Session not found")
    # ORM deletes so analysis results go too, even where the DB does not cascade
    for rec in db.query(Recording).filter(Recording.session_id == session_id).all():
        db.delete(rec)
    # Tuning runs no longer have a basis once the recordings are gone
    for run in db.query(TuningRun).filter(TuningRun.session_id == session_id).all():
        db.delete(run)
    with takes_lock:        # or a take saved in between would lose its file
        db.commit()
        delete_session_files(session_id)
    return {"detail": "Recordings cleared"}


@router.delete("/{session_id}", response_model=DetailResponse)
def delete_session(session_id: int, db: Session = Depends(get_db, scope="function")):
    session = db.query(PianoSession).filter(PianoSession.id == session_id).first()
    if session is None:
        raise HTTPException(status_code=404, detail="Session not found")
    db.delete(session)
    db.commit()
    delete_session_files(session_id)
    return {"detail": "Session deleted"}
