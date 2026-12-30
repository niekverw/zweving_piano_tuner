import React from 'react';
import { IconChevron, IconMore } from '../assets/icons';
import { midiToNoteName } from '../utils/midi';
import { useInputStore } from '../stores/input';
import { usePhoneNotes } from '../shared/usePhoneNotes';
import { usePhoneSheet } from '../stores/phoneSheet';

/** The note in hand on a phone; a tap opens the keyboard. */
export const PhoneNote: React.FC<{ midi: number | null; children?: React.ReactNode }> = ({ midi, children }) => {
  const show = usePhoneSheet((s) => s.show);
  const name = midi === null ? 'Key' : midiToNoteName(midi);
  return (
    <button type="button" className="min-w-0 text-left rounded-control" aria-haspopup="dialog" aria-label={midi === null ? 'Choose a key' : `${name}, choose another key`} onClick={() => show('keys')}>
      <span className="flex items-center gap-2"><b className="text-note tracking-tighter">{name}</b><IconChevron size={20} className="rotate-90 shrink-0" /></span>
      {children && <span className="block text-xs whitespace-nowrap">{children}</span>}
    </button>
  );
};

/** On its side the bar is gone: whether the mic listens, and the menu, stand in the field. */
export const PhoneCorner: React.FC = () => {
  const show = usePhoneSheet((s) => s.show);
  const on = useInputStore((s) => s.active !== null);
  const notes = usePhoneNotes();
  return (
    <div className="phone-corner">
      <button type="button" className="btn min-h-12 w-full" aria-haspopup="dialog" aria-label={`More. Microphone ${on ? 'on' : 'off'}`} onClick={() => show('more')}>
        <span aria-hidden="true" className={`inline-block size-2 rounded-full border border-current ${on ? 'bg-current' : ''}`} /><IconMore size={20} />
      </button>
      {notes.map((n) => <p key={n} className="text-center text-xs">{n}</p>)}
    </div>
  );
};
