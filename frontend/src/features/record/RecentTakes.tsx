import React, { type RefObject } from 'react';
import StatusBadge from '../../components/StatusBadge';
import { checkState, NOTE_STATE_LABEL } from '../../components/noteState';
import { midiToNoteName } from '../../utils/midi';
import type { RecentVerdicts, Verdict } from './recentVerdicts';
import { useFocusFallback } from './useFocusFallback';

/** The verdict as the result below words it: "Recording OK" for an estimate too. */
function word(state: Verdict['state']): string {
  const label = NOTE_STATE_LABEL[checkState(state)];
  return label[0].toUpperCase() + label.slice(1);
}

/** Always there, so that a verdict arriving moves nothing and is read out. */
interface Props extends RecentVerdicts {
  onSelect: (midi: number) => void;
  /** Takes the focus when a "Go back" button goes away. */
  fallback: RefObject<HTMLElement | null>;
  className?: string;
}

const RecentTakes: React.FC<Props> = ({ shown, more, onSelect, fallback, className = '' }) => {
  const onFocus = useFocusFallback(fallback);
  return (
    <div onFocus={onFocus} role="status" className={`flex min-h-10 flex-wrap items-center gap-x-6 gap-y-2 ${className}`}>
      {shown.map(({ midi, state, just }) => {
        const name = midiToNoteName(midi);
        const doubt = state === 'doubtful' || state === 'notMeasured';
        return (
          <span key={midi} className="flex flex-wrap items-center gap-2 whitespace-nowrap">
            <span>{just ? 'Just recorded:' : 'Recorded earlier:'}</span>
            {state === 'analysing' || state === 'notRecorded'
              ? <span>{name} — Analyzing…</span>
              : <StatusBadge state={state}>{name} — {word(state)}</StatusBadge>}
            {doubt && <button type="button" className="btn" onClick={() => onSelect(midi)}>Go back to {name}</button>}
          </span>
        );
      })}
      {more > 0 && <span>and {more} more doubtful</span>}
    </div>
  );
};

export default RecentTakes;
