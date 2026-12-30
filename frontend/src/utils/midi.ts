const NOTE_NAMES = ['C', 'C#', 'D', 'D#', 'E', 'F', 'F#', 'G', 'G#', 'A', 'A#', 'B'];

/** Convert MIDI note number to note name using instrument octave convention.
 *  MIDI 60 = C4 (middle C), MIDI 69 = A4, MIDI 72 = C5. */
export function midiToNoteName(midi: number): string {
  const octave = Math.floor(midi / 12) - 1;
  return `${NOTE_NAMES[midi % 12]}${octave}`;
}

/** MIDI note → equal-temperament frequency, with A4 (MIDI 69) at `a4` Hz. */
export function midiToEtFreq(midi: number, a4 = 440): number {
  return a4 * Math.pow(2, (midi - 69) / 12.0);
}

/** Nearest MIDI note for a given frequency, with A4 at `a4` Hz. */
export function freqToMidi(hz: number, a4 = 440): number {
  return Math.round(69 + 12 * Math.log2(hz / a4));
}
