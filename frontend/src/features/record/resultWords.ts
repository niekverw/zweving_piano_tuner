/** A stored measurement in words and figures. A value that was not measured is never a number. */
import { bAssumed } from '../../shared/runNotes';
import { formatB } from '../../shared/formatB';
import type { NoteState } from '../../components/noteState';
import type { AnalysisResult } from '../../types';

/** The note about B under "Not measured"; it says nothing about the pitch, and never stands beside a measured B. */
export function missingBNote(r: Pick<AnalysisResult, 'B' | 'algorithm_f0'>): string | null {
  return r.B === null && bAssumed(r.algorithm_f0) ? 'typical value used' : null;
}

/** Why the note has the state it has, in the checks' own words; null when it passed. */
export function resultReason(r: Pick<AnalysisResult, 'error_message'>, state: NoteState): string | null {
  if (state === 'notMeasured') return r.error_message ?? 'No pitch could be found.';
  if (state === 'doubtful') return r.error_message ?? 'Weak signal: record it again.';
  return null;
}

/** `tip` only where the label does not explain itself. */
interface DetailRow { label: string; tip?: string; value: string }

/**
 * The number of the key and the stored fields that are not among the figures, with plain labels and what each one is. A field with no
 * value is left out, never shown as a dash. `f0` is the engine's model fundamental from the partial-series fit;
 * a pitch tracker (pYIN) only cross-checks it.
 */
export function detailRows(midi: number, r: AnalysisResult): DetailRow[] {
  const rows: (DetailRow | null)[] = [
    { label: 'MIDI number', value: String(midi) },
    r.f0_et_hz ? { label: 'Equal-temperament pitch', value: `${r.f0_et_hz.toFixed(2)} Hz` } : null,
    r.stretch_factor !== null ? { label: 'Ratio to equal temperament', value: r.stretch_factor.toFixed(5) } : null,
    r.fft_peak_hz ? { label: 'Strongest peak', tip: 'The loudest frequency in the note. That’s often a higher partial and not the pitch.', value: `${r.fft_peak_hz.toFixed(1)} Hz` } : null,
    r.pyin_voiced_ratio !== null ? { label: 'Pitch tracker', tip: 'In how much of the note a separate pitch tracker (pYIN) heard a clear pitch. It only checks the pitch above.', value: `${(r.pyin_voiced_ratio * 100).toFixed(0)}%` } : null,
    r.f0_hz_joint ? { label: 'Pitch, joint fit (research)', tip: 'The pitch from a second measurement (NMF), only to compare.', value: `${r.f0_hz_joint.toFixed(2)} Hz` } : null,
    r.B_joint !== null ? { label: 'Stiffness (B), joint fit (research)', tip: 'The stiffness from a second measurement (NMF). If it agrees with the one above, the methods use the average of the two.', value: formatB(r.B_joint) } : null,
    r.snr_db !== null ? { label: 'Signal to noise', tip: 'How much louder the note is than the room noise. It’s only known when the recording starts quietly.', value: `${r.snr_db.toFixed(1)} dB` } : null,
    r.noise_floor_db !== null ? { label: 'Noise before the note', tip: 'Level of the room noise just before the note, in dB relative to full scale.', value: `${r.noise_floor_db.toFixed(1)} dB` } : null,
    r.spectral_centroid_hz ? { label: 'Brightness', tip: 'The average frequency of the sound, weighted by loudness (spectral centroid).', value: `${Math.round(r.spectral_centroid_hz)} Hz` } : null,
    r.onset_s !== null ? { label: 'Note start', value: `${(r.onset_s * 1000).toFixed(0)} ms` } : null,
    r.duration_s !== null ? { label: 'Measured length', value: `${r.duration_s.toFixed(1)} s` } : null,
  ];
  return rows.filter((x): x is DetailRow => x !== null);
}
