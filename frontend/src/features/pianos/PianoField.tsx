import React from 'react';
import { Link } from 'react-router';
import Field from '../../components/Field';
import MiniQualityMap from '../../components/MiniQualityMap';
import PianoMenu from '../../components/PianoMenu';
import PrivateLabel from './PrivateLabel';
import { usePianoOverview } from './usePianoOverview';
import TextButton from '../../components/TextButton';
import { layoutOf } from '../../shared/layoutChoice';
import { usePianoDialog } from '../../stores/pianoDialog';
import type { Session } from '../../types';

/** How far the tuning is, once a string is tuned. Without a confirmed string layout the total is a common one, and says so. */
const TuningCount: React.FC<{ count: ReturnType<typeof usePianoOverview>['tuning']; onStrings: () => void }> = ({ count, onStrings }) => {
  if (count === undefined) return null;
  if (count.tuned === 0 && !count.assumed) return null;
  return (
    <>
      <p className="text-ink-soft">
        {count.tuned > 0 ? <><b className="text-lg text-ink">{count.tuned}</b> of {count.assumed ? 'about ' : ''}{count.total} strings tuned</> : `About ${count.total} strings`}
      </p>
      {count.assumed && (
        <p className="text-sm text-ink-soft">
          Assumed. <TextButton onClick={onStrings}>Strings per note</TextButton>
        </p>
      )}
    </>
  );
};

/** The piano in hand: what is known about it, and the one or two things to do next. */
const PianoField: React.FC<{ piano: Session; fresh: boolean }> = ({ piano, fresh }) => {
  const { statuses, notMeasured, tuning, counts, summary, line, actions, about, activity } = usePianoOverview(piano, fresh);
  const show = usePianoDialog((s) => s.show);

  return (
    <Field state="act" aria-label="Last used piano" className="@container py-6!">
      <div className="piano-field">
        <div className="min-w-0 [grid-area:name]">
          <h2 className="text-2xl leading-10 font-bold break-words">
            <Link to={`/pianos/${piano.id}/record`} className="hover:underline">{piano.name}</Link>
          </h2>
          <p className="text-ink-soft truncate">{piano.private && <PrivateLabel />}{about}</p>
          <p className="text-ink-soft">{activity}</p>
        </div>
        <div className="min-w-0 [grid-area:keys]">
          <div className="surface border-0! px-3 pt-3 pb-2">
            {statuses ? <MiniQualityMap keyMin={piano.key_min} keyMax={piano.key_max} statuses={statuses} notMeasured={notMeasured} summary={summary} tall />
              : <div className="h-21 skeleton" aria-hidden="true" />}
          </div>
          <p className="mt-2 text-ink-soft">{summary}{line && <> · <span className="text-ink">{line}</span></>}</p>
        </div>
        {/* The strings line comes with the count: its room is kept. */}
        <div className={`flex min-w-0 flex-col gap-2 [grid-area:action] ${layoutOf(piano, piano).assumed ? 'min-h-42' : ''}`}>
          {/* Room for two buttons, whether or not the second comes. */}
          <div className="flex min-h-26 flex-col gap-2">
            {actions ? actions.map((b, i) => <Link key={b.label} to={b.to} className={`btn btn-lg min-h-12 px-3 ${i === 0 ? 'btn-primary' : ''}`}>{b.label}</Link>)
              : <div className="h-12 skeleton" aria-hidden="true" />}
          </div>
          <TuningCount count={tuning} onStrings={() => show({ kind: 'strings', piano })} />
        </div>
        <div className="[grid-area:menu]"><PianoMenu piano={piano} counts={counts} /></div>
      </div>
    </Field>
  );
};

export default PianoField;
