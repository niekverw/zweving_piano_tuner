"""Shared paths for the benchmark (everything generated lives in data/samples/, git-ignored)."""
import os
from pathlib import Path

REPO = Path(__file__).resolve().parents[2]
# $PIANO_SAMPLES moves the whole sample tree (e.g. a worktree that has no data/); $PIANO_RESULTS only the results,
# so the samples can be read from one place and results written to another.
SAMPLES = Path(os.environ.get("PIANO_SAMPLES") or REPO / "data" / "samples")
IOWA = SAMPLES / "iowa"
IOWA_RAW = IOWA / "raw"        # untouched originals (AIFF)
IOWA_WAV = IOWA / "wav"        # trimmed mono 44.1k 16-bit note_{midi:03d}.wav
IOWA_MANIFEST = IOWA / "manifest.json"
SYNTH = SAMPLES / "synth"
SHIFTED = SAMPLES / "shifted"
RESULTS = Path(os.environ.get("PIANO_RESULTS") or SAMPLES / "results")
