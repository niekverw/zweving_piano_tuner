import React from 'react';
import Field from '../../components/Field';
import NoteInHand from './NoteInHand';
import TakeCurveChart from './TakeCurveChart';
import TakeStatus from './TakeStatus';
import PhoneTake from './PhoneTake';
import { usePhone } from '../../shared/usePhone';
import { RECORD_DURATION_MS, type RecordPage } from './useRecordPage';

/** The take in hand: the note, its loudness as it comes in, and its state. On a phone the same fills the screen. */
const TakeField: React.FC<{ page: RecordPage; onDetails: () => void }> = ({ page, onDetails }) => (usePhone() ? (
  <Field state={page.view.field} aria-label="Recording" className="one-screen"><PhoneTake page={page} onDetails={onDetails} /></Field>
) : (
  <Field state={page.view.field} aria-label="Recording" className="@container flex">
    <div className="grid w-full min-h-82 gap-x-(--size-gap) gap-y-4 [@media(max-height:820px)]:min-h-67 @min-[880px]:grid-cols-[240px_minmax(0,1fr)_360px] @min-[1340px]:grid-cols-[270px_minmax(0,1fr)_420px]">
      <NoteInHand page={page} />
      <TakeCurveChart curve={page.curve} durationMs={RECORD_DURATION_MS} />
      <TakeStatus page={page} />
    </div>
  </Field>
));

export default TakeField;
