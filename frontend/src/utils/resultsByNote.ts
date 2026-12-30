import type { AnalysisResult, NoteMap, Recording } from '../types';

/** Analysis results keyed by MIDI note (the API keys them by recording). One place for this lookup. */
export function resultsByNote(recordings: Pick<Recording, 'id' | 'midi_note'>[], results: AnalysisResult[]): NoteMap<AnalysisResult> {
  const midiOf: Record<number, number> = {};
  for (const rec of recordings) midiOf[rec.id] = rec.midi_note;
  const out: NoteMap<AnalysisResult> = {};
  for (const r of results) {
    const midi = midiOf[r.recording_id];
    if (midi !== undefined) out[midi] = r;
  }
  return out;
}
