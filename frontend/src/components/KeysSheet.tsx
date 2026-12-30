import React, { useState } from 'react';
import Dialog from './Dialog';
import PianoKeyboard from './PianoKeyboard';
import { midiToNoteName } from '../utils/midi';

interface KeysSheetProps extends Omit<React.ComponentProps<typeof PianoKeyboard>, 'large' | 'keyMin' | 'keyMax'> {
  keyMin: number;
  keyMax: number;
  onClose: () => void;
  /** What the colours of the keys mean, and what can be done with the chosen one. */
  children: React.ReactNode;
}

const octaveOf = (midi: number) => Math.floor(midi / 12);

/** The keyboard on a phone: one octave at a time, its keys as wide as a finger. Choosing a key closes it. */
const KeysSheet: React.FC<KeysSheetProps> = ({ keyMin, keyMax, selectedMidi, onKeyClick, onClose, children, ...keys }) => {
  const [octave, setOctave] = useState(octaveOf(selectedMidi ?? 60));
  const low = Math.max(keyMin, octave * 12);
  const high = Math.min(keyMax, octave * 12 + 11);
  return (
    <Dialog title="Choose a key" onClose={onClose} closeButton>
      {/* There is room for the whole legend here: nothing to scroll sideways. */}
      <div className="flex flex-col gap-3 landscape:gap-1 landscape:-mt-2 [&_ul]:h-auto [&_ul]:flex-wrap">
        <div className="flex items-center justify-between">
          <button type="button" className="btn btn-lg" disabled={octave <= octaveOf(keyMin)} onClick={() => setOctave(octave - 1)}>Lower</button>
          <b className="text-lg" aria-live="polite">{midiToNoteName(low)} to {midiToNoteName(high)}</b>
          <button type="button" className="btn btn-lg" disabled={octave >= octaveOf(keyMax)} onClick={() => setOctave(octave + 1)}>Higher</button>
        </div>
        <PianoKeyboard {...keys} large keyMin={low} keyMax={high} selectedMidi={selectedMidi} onKeyClick={(midi) => { onKeyClick?.(midi); onClose(); }} />
        {children}
      </div>
    </Dialog>
  );
};

export default KeysSheet;
