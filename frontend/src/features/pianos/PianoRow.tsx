import React from 'react';
import { Link } from 'react-router';
import MiniQualityMap from '../../components/MiniQualityMap';
import PianoMenu from '../../components/PianoMenu';
import PrivateLabel from './PrivateLabel';
import { usePianoOverview } from './usePianoOverview';
import type { Session } from '../../types';

/** One of the other pianos, in the columns of the field above: what it is, its keys and the next step, and the main button. */
const PianoRow: React.FC<{ piano: Session; fresh: boolean }> = ({ piano, fresh }) => {
  const { statuses, notMeasured, counts, summary, line, actions, about, activity } = usePianoOverview(piano, fresh);
  const titleId = `piano-${piano.id}-title`;
  return (
    <li className="@container border-t">
      <article aria-labelledby={titleId} className="piano-row py-3">
        <div className="min-w-0 [grid-area:name]">
          <h3 id={titleId} className="text-xl font-bold break-words">
            <Link to={`/pianos/${piano.id}/record`} className="hover:underline">{piano.name}</Link>
          </h3>
          <p className="text-sm text-ink-soft truncate">{piano.private && <PrivateLabel />}{about}</p>
          <p className="text-sm text-ink-soft">{activity}</p>
        </div>
        <div className="min-w-0 [grid-area:keys]">
          {statuses ? <MiniQualityMap keyMin={piano.key_min} keyMax={piano.key_max} statuses={statuses} notMeasured={notMeasured} summary={summary} />
            : <div className="h-10 skeleton" aria-hidden="true" />}
          <p className="text-sm text-ink-soft min-h-5 mt-2">{summary}{line && <> · <span className="text-ink">{line}</span></>}</p>
        </div>
        {actions ? <Link to={actions[0].to} className="btn [grid-area:action]">{actions[0].label}</Link>
          : <div className="h-10 skeleton [grid-area:action]" aria-hidden="true" />}
        <div className="[grid-area:menu]"><PianoMenu piano={piano} counts={counts} /></div>
      </article>
    </li>
  );
};

export default PianoRow;
