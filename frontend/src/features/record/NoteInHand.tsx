import React from 'react';
import { Link } from 'react-router';
import { midiToNoteName } from '../../utils/midi';
import TextButton from '../../components/TextButton';
import { keyCount } from '../../shared/pianoProgress';
import type { NextKey } from './nextKey';
import type { RecordPage } from './useRecordPage';

const NEXT_WORDS: Record<NextKey['kind'], string> = { redo: 'Next to record again', record: 'Next to record' };

/** The selected note (its top on the line of the graph and of the state's word), the way to the next one that needs a recording, the button for the curve, and the way to Compare once every key has a recording. */
const NoteInHand: React.FC<{ page: RecordPage }> = ({ page: { midi, piano, duplicate, next, compareLink, select, first, otherKeys, recordedCount, curveButton } }) => (
  <div className="flex min-w-0 flex-col justify-between gap-3">
    <div>
      {midi === null ? <p className="text-lg">{piano?.name}</p> : <p className="-mt-2 text-reading font-bold">{midiToNoteName(midi)}</p>}
      {first && <p className="mt-2"><b>{first.keys.length - first.left.length}</b> of {first.keys.length} marked keys recorded</p>}
      {otherKeys && !first && piano && <p className="mt-2"><b>{recordedCount}</b> of {keyCount(piano)} keys recorded</p>}
      {otherKeys && <TextButton onClick={otherKeys.choose}>{otherKeys.label}</TextButton>}
      {duplicate && <p className="mt-2">This note has several recordings. A new one replaces them.</p>}
    </div>
    <div className="flex flex-col items-start gap-2">
      {next && (
        <button type="button" className="btn" onClick={() => select(next.midi)}>
          {NEXT_WORDS[next.kind]}: {midiToNoteName(next.midi)}
        </button>
      )}
      {curveButton && <button type="button" className={`btn ${curveButton.main ? 'btn-primary btn-lg' : ''}`} disabled={!curveButton.press} onClick={curveButton.press ?? undefined}>{curveButton.label}</button>}
      {compareLink && <Link to={compareLink} className="btn">Go to Analyze</Link>}
    </div>
  </div>
);

export default NoteInHand;
