import React from 'react';
import { checkState, NOTE_FILL, NOTE_MARK, NOTE_STATE_LABEL, type NoteState } from './noteState';
import { IconTick } from '../assets/icons';

const DISC: Record<(typeof NOTE_FILL)[NoteState], string> = {
  notRecorded: 'bg-key-white', passed: 'bg-key-passed-white', doubtful: 'bg-key-doubtful-white', notMeasured: 'bg-key-unmeasured-white',
};

/** A disc with the state's mark and colour (a tick when passed), before the words that name it. */
const StatusBadge: React.FC<{ state: NoteState; children?: React.ReactNode }> = ({ state: noted, children }) => {
  const state = checkState(noted);
  return (
  <span className="inline-flex items-center gap-2 text-lg font-bold">
    <span aria-hidden="true" className={`grid place-items-center shrink-0 size-6 rounded-full border border-key-edge text-sm text-key-on-mark ${DISC[NOTE_FILL[state]]}`}>
      {NOTE_MARK[state] ?? (state === 'passed' && <IconTick size={14} />)}
    </span>
    {children ?? NOTE_STATE_LABEL[state][0].toUpperCase() + NOTE_STATE_LABEL[state].slice(1)}
  </span>
  );
};

export default StatusBadge;
