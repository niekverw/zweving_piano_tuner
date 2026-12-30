import React from 'react';
import { STRING_NAMES, type Step, type StringName } from '../../shared/strings';
import { ROLE_WORDS, stringLabel } from './guide/words';

/** One button under each string of the drawing: which string is being tuned, and what the others do. */
const StringSelector: React.FC<{ step: Step; marked: boolean; onChoose: (string: StringName) => void }> = ({ step, marked, onChoose }) => (
  <div role="group" aria-label="String to tune" className="grid grid-cols-3 gap-1 h-13">
    {STRING_NAMES.map((name) => {
      const role = step.roles[name];
      if (role === 'absent') {
        return <p key={name} className="text-xs text-ink-soft text-center self-center">{ROLE_WORDS.absent}</p>;
      }
      return (
        <button key={name} type="button" className="string-button" data-role={role} aria-pressed={role === 'tune'} onClick={() => onChoose(name)}>
          <b className="block">{stringLabel(name)}</b>
          <span className="block text-xs">{role === 'tune' && marked ? 'Tuned' : ROLE_WORDS[role]}</span>
        </button>
      );
    })}
  </div>
);

export default StringSelector;
