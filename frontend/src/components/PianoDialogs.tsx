import React, { useEffect, useState } from 'react';
import { useLocation, useNavigate } from 'react-router';
import ConfirmDialog from './ConfirmDialog';
import PianoForm from '../shared/PianoForm';
import { StringLayoutDialog } from '../shared/StringLayoutDialog';
import { usePianoDialog, type PianoDialog } from '../stores/pianoDialog';
import { useSessionStore } from '../stores/session';
import type { SessionCreate } from '../types';

const count = (n: number, one: string) => `${n} ${n === 1 ? one : `${one}s`}`;
type Question<K extends PianoDialog['kind']> = Extract<PianoDialog, { kind: K }> & { onClose: () => void };

/** A question whose dialog stays, with what went wrong, until it is done. */
const Confirm: React.FC<{ title: string; confirmLabel: string; /** Said here; without it the toast says it. */ failed?: string; act: () => Promise<boolean>; onDone: () => void; onClose: () => void; children: React.ReactNode }> = ({ title, confirmLabel, failed, act, onDone, onClose, children }) => {
  const [state, setState] = useState<'ask' | 'busy' | 'failed'>('ask');
  return (
    <ConfirmDialog
      title={title} confirmLabel={confirmLabel} busy={state === 'busy'} onCancel={onClose}
      onConfirm={() => { setState('busy'); void act().then((ok) => { if (ok) onDone(); else setState('failed'); }); }}
    >
      {children}
      {state === 'failed' && failed && <p role="alert" className="font-semibold">{failed} Try again.</p>}
    </ConfirmDialog>
  );
};

const Unmark: React.FC<Question<'unmark'>> = ({ piano, marked, onClose }) => {
  const clearMarks = useSessionStore((s) => s.clearMarks);
  const strings = count(marked, 'string');
  return (
    <Confirm title={`Unmark ${marked === 1 ? '' : 'all '}${strings}?`} confirmLabel={`Unmark ${strings}`} failed="The strings are still marked." act={() => clearMarks(piano)} onDone={onClose} onClose={onClose}>
      <p>
        You’ll start again from the first string of {piano.name}. The recordings and curves stay.{' '}
        {piano.mine ? 'This can’t be undone.' : 'This isn’t saved: when you reload the page, the stored marks are back.'}
      </p>
    </Confirm>
  );
};

const DeleteRecordings: React.FC<Question<'deleteRecordings'>> = ({ piano, recorded, onClose }) => {
  const resetRecordings = useSessionStore((s) => s.resetRecordings);
  return (
    <Confirm title="Delete all recordings?" confirmLabel={recorded === null ? 'Delete all recordings' : `Delete ${count(recorded, 'recording')}`} act={() => resetRecordings(piano.id)} onDone={onClose} onClose={onClose}>
      <p>This deletes, for “{piano.name}”:</p>
      <ul className="list-disc pl-6">
        <li>{recorded === null ? 'all recordings' : `all ${count(recorded, 'recording')}`} and their sound files</li>
        <li>their measurements and all curves</li>
      </ul>
      <p className="text-ink-soft">The piano itself and its tuned strings stay. This can’t be undone.</p>
    </Confirm>
  );
};

/** Says everything that goes with a piano before it is deleted. */
const DeletePiano: React.FC<Question<'delete'>> = ({ piano, recorded, marked, onClose }) => {
  const deleteSession = useSessionStore((s) => s.deleteSession);
  const navigate = useNavigate();
  const make = [piano.piano_make, piano.piano_model].filter(Boolean).join(' ');
  return (
    <Confirm
      title={`Delete “${piano.name}”?`}
      confirmLabel={recorded ? `Delete piano and ${count(recorded, 'recording')}` : 'Delete piano'}
      act={() => deleteSession(piano.id)}
      onDone={() => { onClose(); void navigate('/', { replace: true, state: { deleted: true } }); }}
      onClose={onClose}
    >
      <p>This deletes:</p>
      <ul className="list-disc pl-6">
        <li>the piano “{piano.name}”{make ? ` (${make})` : ''}</li>
        <li>{recorded === null ? 'all of its recordings' : recorded === 0 ? 'its recordings (there are none)' : `all ${recorded} of its recordings and their sound files`}</li>
        <li>their measurements and all its curves</li>
        {marked === null && <li>its tuning progress, if there is any (it couldn’t be read)</li>}
        {!!marked && <li>its tuning progress: {count(marked, 'string')} marked as tuned</li>}
      </ul>
      <p className="text-ink-soft">This can’t be undone.</p>
    </Confirm>
  );
};

/** Everything that is asked or changed about a piano, whichever page it was opened from. */
const PianoDialogs: React.FC = () => {
  const { open, close } = usePianoDialog();
  const { pathname } = useLocation();
  const navigate = useNavigate();
  const createSession = useSessionStore((s) => s.createSession);
  const updateSession = useSessionStore((s) => s.updateSession);
  // Leaving the page closes what is open over it. In the cleanup, so that what the next page opens stays.
  useEffect(() => close, [pathname, close]);

  const create = async (payload: SessionCreate): Promise<boolean> => {
    const created = await createSession(payload);
    // Not when another piano was opened while this one was being created.
    if (created && useSessionStore.getState().currentSession?.id === created.id) void navigate(`/pianos/${created.id}/record`);
    return created !== null;
  };

  switch (open?.kind) {
    case undefined: return null;
    case 'create': return <PianoForm piano={null} onClose={close} onSubmit={create} />;
    case 'edit': return <PianoForm piano={open.piano} onClose={close} onSubmit={(payload) => updateSession(open.piano.id, payload)} />;
    case 'strings': return <StringLayoutDialog piano={open.piano} onClose={close} />;
    case 'unmark': return <Unmark {...open} onClose={close} />;
    case 'deleteRecordings': return <DeleteRecordings {...open} onClose={close} />;
    case 'delete': return <DeletePiano {...open} onClose={close} />;
  }
};

export default PianoDialogs;
