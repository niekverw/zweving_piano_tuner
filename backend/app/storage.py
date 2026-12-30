"""The recordings: where they are and how they are stored.  Everything that reads or writes them goes through here.

A take is stored as FLAC: lossless, at its own sample rate, channels and bit depth."""
import io
import os
import secrets
import shutil
import tempfile
import threading
from pathlib import Path

import numpy as np
import soundfile as sf

STORAGE_PATH = os.getenv("STORAGE_PATH", "./storage")
AUDIO_TYPE = "audio/flac"

# input -> stored, with the same number of bits.  FLAC has no float and no 32 bit: those are refused, never rounded.
_FLAC_SUBTYPE = {"PCM_U8": "PCM_S8", "PCM_S8": "PCM_S8", "PCM_16": "PCM_16", "PCM_24": "PCM_24"}


# Held while the row of a note is changed to another take (or to none) and the files follow, and while a finished
# analysis is stored.  One process serves the app.
takes_lock = threading.Lock()


class NotExact(ValueError):
    """This audio cannot be stored without changing its samples."""


def _folder(session_id: int) -> Path:
    return Path(STORAGE_PATH) / "sessions" / str(int(session_id))


def new_take_path(session_id: int, midi_note: int) -> Path:
    """A name no take has had.  The row of the note says which file is its take (wav_path), so a new take never
    touches the old one: one commit changes row and audio together."""
    return _folder(session_id) / f"note_{midi_note:03d}-{secrets.token_hex(4)}.flac"


def _samples(source) -> tuple:
    with sf.SoundFile(source) as snd:
        # int32 holds every integer format exactly
        return snd.samplerate, snd.channels, snd.subtype, snd.read(dtype="int32", always_2d=True)


def to_flac(source) -> bytes:
    """`source` (a path or a file object) as FLAC, decoded again and compared sample by sample."""
    rate, channels, subtype, samples = _samples(source)
    stored = _FLAC_SUBTYPE.get(subtype)
    if stored is None:
        raise NotExact(f"{subtype} audio cannot be stored exactly")
    out = io.BytesIO()
    sf.write(out, samples, rate, format="FLAC", subtype=stored)
    out.seek(0)
    *back, decoded = _samples(out)
    if back != [rate, channels, stored] or not np.array_equal(decoded, samples):
        raise RuntimeError("the FLAC file does not hold the same samples")
    return out.getvalue()


def write_take(path: Path, data: bytes) -> None:
    """All or nothing, and on the disk when it returns: the take before it is removed next."""
    path.parent.mkdir(parents=True, exist_ok=True)
    fd, tmp_path = tempfile.mkstemp(dir=path.parent, prefix=f"{path.stem}-", suffix=".tmp")
    try:
        with os.fdopen(fd, "wb") as f:
            f.write(data)
            f.flush()
            os.fsync(f.fileno())
        os.replace(tmp_path, path)
        folder = os.open(path.parent, os.O_RDONLY)
        try:
            os.fsync(folder)
        finally:
            os.close(folder)
    except Exception:
        if os.path.exists(tmp_path):
            os.remove(tmp_path)
        raise


def drop_other_takes(session_id: int, midi_note: int, kept: list[str]) -> None:
    """Removes what is left of other takes of a note: replaced ones, and files of an upload that was not saved.
    `kept`: the wav_path of its row.  Nothing is removed unless that file is there: it may be all that is left."""
    folder, note = _folder(session_id), f"note_{midi_note:03d}"
    names = {Path(p).name for p in kept}
    if not names or not all((folder / name).is_file() for name in names):
        return
    for pattern in (f"{note}.flac", f"{note}-*.flac", f"{note}-*.tmp"):
        for path in folder.glob(pattern):
            if path.name not in names:
                path.unlink(missing_ok=True)


def delete_session_files(session_id: int) -> None:
    """Delete the recordings of one session. Missing files are fine."""
    shutil.rmtree(_folder(session_id), ignore_errors=True)


def _session_files(session_id: int):
    for path in _folder(session_id).glob("*"):
        try:
            yield path.stat()
        except OSError:             # replaced or removed while we looked
            continue


def session_bytes(session_id: int) -> int:
    return sum(s.st_size for s in _session_files(session_id))
