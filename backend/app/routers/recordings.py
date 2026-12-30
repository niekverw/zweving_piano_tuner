import io
import os
import wave
from datetime import datetime
from pathlib import Path

from fastapi import APIRouter, Depends, HTTPException, UploadFile, File, BackgroundTasks, Request
from fastapi.responses import FileResponse
from sqlalchemy.orm import Session
from typing import List
import soundfile as sf

from .. import limits, storage
from ..access import current_user
from ..database import SessionLocal, get_db
from ..models import Recording, PianoSession, User
from ..origin import not_from_another_site
from ..schemas import RecordingResponse
from ..worker import analyze_recording_queued

router = APIRouter()


def _plain_wav(contents: bytes) -> bytes:
    """The PCM samples in a WAV file written by ourselves.  A WAV can hold any codec (ADPCM, GSM, MP3...) and chunk:
    what was sent reaches libsndfile, which is written in C, as plain samples only."""
    out = io.BytesIO()
    with wave.open(io.BytesIO(contents)) as given, wave.open(out, "wb") as plain:
        plain.setparams(given.getparams())
        plain.writeframes(given.readframes(given.getnframes()))
    return out.getvalue()


def _to_stored(contents: bytes) -> bytes:
    """The upload as the FLAC file to keep; refuses what the analysis should never see.  The header is judged before
    the samples are decoded."""
    try:
        contents = _plain_wav(contents)
    except Exception:
        raise HTTPException(status_code=400, detail="The recording is not a plain (PCM) WAV file")
    seconds = limits.MAX_UPLOAD_SECONDS
    try:
        with sf.SoundFile(io.BytesIO(contents)) as snd:
            if not (0 < snd.frames and 1 <= snd.channels <= 2 and 8000 <= snd.samplerate <= 192000):
                raise ValueError("unusable")
            if snd.frames > seconds * snd.samplerate:
                raise HTTPException(status_code=413, detail=f"The recording is too long (max {seconds} s)")
        return storage.to_flac(io.BytesIO(contents))
    except HTTPException:
        raise
    except storage.NotExact:
        raise HTTPException(status_code=400, detail="Send 16-bit or 24-bit audio: this format cannot be kept exactly")
    except Exception:
        raise HTTPException(status_code=400, detail="The recording is empty or unreadable")


def read_take(file: UploadFile) -> bytes:
    """An uploaded take as the FLAC file it is stored (or measured) as."""
    max_bytes = limits.MAX_UPLOAD_BYTES
    contents = file.file.read(max_bytes + 1)
    if len(contents) > max_bytes:
        raise HTTPException(status_code=413, detail=f"File too large (max {max_bytes // 1024 ** 2} MB)")
    return _to_stored(contents)


@router.get("/{session_id}/recordings", response_model=List[RecordingResponse])
def list_recordings(session_id: int, db: Session = Depends(get_db, scope="function")):
    session = db.query(PianoSession).filter(PianoSession.id == session_id).first()
    if session is None:
        raise HTTPException(status_code=404, detail="Session not found")
    return (
        db.query(Recording)
        .filter(Recording.session_id == session_id)
        .order_by(Recording.midi_note)
        .all()
    )


@router.post("/{session_id}/recordings/upload/{midi_note}", response_model=RecordingResponse)
def upload_recording(
    session_id: int,
    midi_note: int,
    background_tasks: BackgroundTasks,
    request: Request,
    file: UploadFile = File(...),
    db: Session = Depends(get_db, scope="function"),
    user: User = Depends(current_user),
):
    session = db.query(PianoSession).filter(PianoSession.id == session_id).first()
    if session is None:
        raise HTTPException(status_code=404, detail="Session not found")

    if not (21 <= midi_note <= 108):
        raise HTTPException(status_code=400, detail="midi_note must be between 21 and 108")

    flac = read_take(file)
    client = limits.client_of(request)
    limits.reserve("analysis", client)      # released by the job
    try:
        limits.check_upload_room(db, len(flac), user.id)
        recording, audio_path = _save_take(db, session_id, midi_note, flac)
    except BaseException:
        limits.release("analysis", client)
        raise
    background_tasks.add_task(analyze_recording_queued, recording.id, audio_path, midi_note, client, reserved=True)
    return recording


def _save_take(db: Session, session_id: int, midi_note: int, flac: bytes) -> tuple[RecordingResponse, str]:
    """The new take becomes the note's: its file first, then the row in one commit, then the old file goes.  Whatever
    fails, the row names a file that is there, with the analysis (or the job) that belongs to it."""
    path = storage.new_take_path(session_id, midi_note)
    with storage.takes_lock:
        storage.write_take(path, flac)
        recording = (
            db.query(Recording)
            .filter(Recording.session_id == session_id, Recording.midi_note == midi_note)
            .first()
        )
        if recording is None:
            recording = Recording(session_id=session_id, midi_note=midi_note)
            db.add(recording)
        recording.wav_path = str(path)
        recording.status = "analyzing"
        recording.created_at = datetime.utcnow()     # when this take was made
        recording.snr_db = None
        recording.analysis_result = None             # of the old take: deleted with this commit
        db.flush()
        db.refresh(recording)
        saved = RecordingResponse.model_validate(recording)     # nothing is read after the commit
        try:
            db.commit()
        except Exception:
            # The connection can be lost after the database has committed: then the take is saved and needs its job.
            # If it cannot be told, both files stay, until the next take of the note or the next start.
            if not _names(saved.id, str(path)):
                raise
        storage.drop_other_takes(session_id, midi_note, [str(path)])
    return saved, str(path)


def _names(recording_id: int, wav_path: str) -> bool:
    with SessionLocal() as db:
        return db.query(Recording.id).filter(Recording.id == recording_id,
                                             Recording.wav_path == wav_path).first() is not None


@router.post("/{session_id}/recordings/{midi_note}/analyze", response_model=RecordingResponse)
def reanalyze_recording(
    session_id: int,
    midi_note: int,
    background_tasks: BackgroundTasks,
    request: Request,
    db: Session = Depends(get_db, scope="function"),
):
    recording = (
        db.query(Recording)
        .filter(Recording.session_id == session_id, Recording.midi_note == midi_note)
        .first()
    )
    if recording is None:
        raise HTTPException(status_code=404, detail="Recording not found")
    audio_path = recording.wav_path
    if not audio_path or not Path(audio_path).exists():
        raise HTTPException(status_code=404, detail="The recording is not found on disk")
    # Not counted against the queue (a user's pianos can all be analysed again at once): a recording waits only once,
    # in one statement so that requests sent at the same moment cannot queue it twice, and see worker._turn.
    if not (db.query(Recording).filter(Recording.id == recording.id, Recording.status != "analyzing")
            .update({Recording.status: "analyzing"})):
        raise HTTPException(status_code=409, detail="Recording is already being analyzed")
    db.commit()
    db.refresh(recording)
    background_tasks.add_task(analyze_recording_queued, recording.id, audio_path, midi_note,
                              limits.client_of(request))
    return recording


# "wav" in the address is from before: the file is FLAC.  For playing, not downloading: no file name.
@router.get("/{session_id}/recordings/wav/{midi_note}", dependencies=[Depends(not_from_another_site)])
def get_recording_wav(session_id: int, midi_note: int, db: Session = Depends(get_db, scope="function")):
    recording = (
        db.query(Recording)
        .filter(Recording.session_id == session_id, Recording.midi_note == midi_note)
        .first()
    )
    if recording is None or not recording.wav_path:
        raise HTTPException(status_code=404, detail="Recording not found")
    if not os.path.exists(recording.wav_path):
        raise HTTPException(status_code=404, detail="The recording is not found on disk")
    # no-cache: a browser may store it but asks every time, so it never plays an old take, or one of a piano that has
    # become private.  Not no-store, like the rest (main.py): a browser may keep what it plays in parts (Range).
    return FileResponse(recording.wav_path, media_type=storage.AUDIO_TYPE, headers={"Cache-Control": "private, no-cache"})
