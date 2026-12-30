import React, { useRef } from 'react';
import { Link } from 'react-router';
import MiniQualityMap from '../../components/MiniQualityMap';
import { PhoneCorner, PhoneNote } from '../../components/PhoneCorner';
import TextButton from '../../components/TextButton';
import { centsWords } from '../../shared/centsWords';
import { midiToNoteName } from '../../utils/midi';
import RecentTakes from './RecentTakes';
import TakeCurveChart from './TakeCurveChart';
import { TakeButtons, TakeWord } from './TakeStatus';
import { RECORD_DURATION_MS, type RecordPage } from './useRecordPage';
import { atPitch, usePianoA4 } from '../../shared/pianoPitch';

/** Record on a phone, one screen: the note, the state, the loudness, what was measured, and the buttons at the thumb. */
const PhoneTake: React.FC<{ page: RecordPage; onDetails: () => void }> = ({ page, onDetails }) => {
  const { piano, midi, next, compareLink, last, recordedCount, duplicate, alert, notice, uploadError, phase, first, beforeCurve, otherKeys, curveButton } = page;
  const total = first ? first.keys.length : piano ? piano.key_max - piano.key_min + 1 : 0;
  const done = first ? total - first.left.length : recordedCount;
  const tuneNow = curveButton?.main === true;
  const details = useRef<HTMLButtonElement>(null);
  const a4 = usePianoA4();
  const cents = last.result && last.note !== 'analysing' ? centsWords(atPitch(last.result, a4)) : null;
  return (
    <div className="phone-grid">
      <div className="phone-head">
        <PhoneNote midi={midi} />
        {piano && <div className="flex flex-col items-end justify-center text-right text-sm">
          <p><b>{done}</b> of {total} {first && 'marked keys '}{otherKeys && !first && 'keys '}recorded</p>
          {otherKeys && <TextButton onClick={otherKeys.choose}>{otherKeys.label}</TextButton>}
        </div>}
      </div>
      <TakeWord page={page} className={`readout pt-3 landscape:*:first:min-h-14 ${beforeCurve ? '*:nth-2:min-h-[2lh] landscape:*:nth-2:min-h-[3lh]' : ''}`} />
      <div className={`phone-main min-w-0 *:min-h-0! ${beforeCurve ? 'grid grid-rows-[auto_minmax(0,1fr)] gap-2 landscape:block' : ''}`}>
        {/* The marked keys are far apart: where this one is on the piano. */}
        {piano && beforeCurve && <div className="surface border-0! px-2 pt-2 pb-1 landscape:hidden"><MiniQualityMap keyMin={piano.key_min} keyMax={piano.key_max} statuses={page.keyStatuses} notMeasured={page.notMeasured} marked={new Set(first?.left)} selected={midi} summary={`${done} of ${total} ${first ? 'marked ' : ''}keys recorded`} /></div>}
        <TakeCurveChart curve={page.curve} durationMs={RECORD_DURATION_MS} />
      </div>
      {/* What went wrong is long and comes first: it takes this room too. */}
      {!alert && <div className="phone-status flex items-center justify-between gap-2 pb-1 text-sm">
        <div className="min-w-0">
          {duplicate && <p>This note has several recordings. A new one replaces them.</p>}
          {cents && !notice && <p className="text-lg font-semibold">{last.result?.f0_estimated && '≈ '}{cents.value} ¢ {cents.margin}</p>}
          <RecentTakes {...last.verdicts} onSelect={page.select} fallback={details} className="min-h-0!" />
        </div>
        <button ref={details} type="button" className="btn shrink-0" onClick={onDetails}>Details</button>
      </div>}
      <TakeButtons page={page} className="phone-buttons phone-buttons-wrap">
        {/* No room for a fourth: beside Cancel, Go to Tune takes the place of Next. */}
        {next && phase !== 'recording' && !uploadError && curveButton?.press !== null && !(tuneNow && phase === 'listening') && <button type="button" className="btn" onClick={() => page.select(next.midi)}>Next: {midiToNoteName(next.midi)}</button>}
        {/* While it calculates, its longer text takes the place of Next. */}
        {curveButton && phase !== 'recording' && (tuneNow || phase !== 'listening') && !uploadError && <button type="button" className={`btn ${curveButton.main ? 'btn-primary' : 'text-sm'}`} disabled={!curveButton.press} onClick={curveButton.press ?? undefined}>{curveButton.label}</button>}
        {/* With a key still to do, Analyze is in the tabs. */}
        {compareLink && !next && !curveButton && phase !== 'recording' && !uploadError && <Link to={compareLink} className="btn">Analyze</Link>}
      </TakeButtons>
      <PhoneCorner />
    </div>
  );
};

export default PhoneTake;
