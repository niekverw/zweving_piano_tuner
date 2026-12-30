"""A take that is measured and checked like a saved one, and then forgotten: for trying on any piano."""
import tempfile
from datetime import datetime

from fastapi import APIRouter, File, HTTPException, Path, Request, UploadFile
import anyio.to_thread

from .. import limits, worker
from ..models import AnalysisResult
from ..provenance import analysis_out_of_date, current_measurement_hash
from ..schemas import KEY_HIGH, KEY_LOW, TryResponse
from .recordings import read_take
from engine.pitch import f0_margin_cents
from engine.profiles import default_settings

router = APIRouter()


def _measure(flac: bytes, midi_note: int) -> tuple:
    # in /tmp only while it is measured; gone also when that fails
    with tempfile.NamedTemporaryFile(suffix=".flac") as take:
        take.write(flac)
        take.flush()
        return worker.measure(take.name, midi_note)


@router.post("/try/{midi_note}", response_model=TryResponse)
async def try_take(request: Request, midi_note: int = Path(ge=KEY_LOW, le=KEY_HIGH), file: UploadFile = File(...)):
    client = limits.client_of(request)
    limits.reserve("try", client)
    try:
        flac = await anyio.to_thread.run_sync(read_take, file)
        fields, status, snr_db = await worker.limited("analysis", worker.ANALYSIS_CONCURRENCY, _measure, flac, midi_note)
    finally:
        limits.release("try", client)
    result = AnalysisResult(id=0, recording_id=0, created_at=datetime.utcnow(), **fields)
    result.out_of_date = analysis_out_of_date(result, current_measurement_hash())
    result.f0_margin_cents = f0_margin_cents(result.f0_sigma_cents, default_settings().measurement)
    return {"midi_note": midi_note, "status": status, "snr_db": snr_db, "result": result}
