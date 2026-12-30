import React from 'react';
import { PhoneNote } from '../../components/PhoneCorner';
import { STRING_NAMES, type Step, type StringName, type StringRole } from '../../shared/strings';
import { stringLabel, stringTitle } from './guide/words';
import type { Turn } from './tuneView';

const WORDS: Record<StringRole, string> = { tune: 'Tune', reference: 'Match', muted: 'Mute', absent: 'None' };

/** The pin of one string, with the way to turn it, or the mute under it. */
const Pin: React.FC<{ role: StringRole; turn: Turn | null }> = ({ role, turn }) => (
  <svg aria-hidden="true" width="48" height="44" viewBox="0 0 48 44" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
    <circle cx="24" cy="21" r="9" /><rect x="20.5" y="17.500" width="7" height="7" fill={role === 'tune' ? 'currentColor' : 'none'} />
    {role === 'muted' && <path d="M14 33h20l-3 10h-14z" fill="currentColor" stroke="none" />}
    {(role === 'tune' || role === 'reference') && <path d="M24 30v13" strokeWidth={role === 'tune' ? 5 : 2} />}
    {role === 'tune' && turn && (
      <g data-turn={turn} transform={turn === 'clockwise' ? undefined : 'translate(48 0) scale(-1 1)'} strokeWidth="3.5"><path d="M8 15A17 17 0 0 1 38 12M39 3l-.5 10-9-2.500" /></g>
    )}
  </svg>
);

/** On a phone: the note, which opens the keyboard, and a button per string with its pin. */
const PhoneHead: React.FC<{ step: Step; marked: boolean; turn: Turn | null; onChooseString: (string: StringName) => void }> = ({ step, marked, turn, onChooseString }) => (
  <div className="phone-head">
    <PhoneNote midi={step.midi}><h2 className="inline text-xs font-normal">{stringTitle(step)}</h2>{step.count > 1 && `, ${step.index + 1} of ${step.count}`}{marked && ', tuned'}</PhoneNote>
    <div role="group" aria-label="String to tune" className="flex shrink-0 gap-1">
      {STRING_NAMES.filter((name) => step.roles[name] !== 'absent').map((name) => {
        const role = step.roles[name];
        return (
          <button key={name} type="button" className="string-button flex w-14 landscape:w-12 flex-col items-center justify-center" data-role={role} aria-pressed={role === 'tune'}
            aria-label={`${stringLabel(name)}: ${WORDS[role]}${role === 'tune' && turn ? `, turn ${turn === 'anticlockwise' ? 'counterclockwise' : turn}` : ''}`} onClick={() => onChooseString(name)}>
            <Pin role={role} turn={turn} />
            <b className="text-xs">{role === 'tune' && marked ? 'Tuned' : WORDS[role]}</b>
          </button>
        );
      })}
    </div>
  </div>
);

export default PhoneHead;
