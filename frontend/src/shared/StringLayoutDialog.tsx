/** The question how many strings each note of a piano has. */
import React, { useRef, useState } from 'react';
import Dialog from '../components/Dialog';
import DialogActions from '../components/DialogActions';
import { useSessionStore } from '../stores/session';
import type { Session } from '../types';
import { layoutFields, layoutOf } from './layoutChoice';
import StringLayoutControls from './StringLayoutControls';

const AssumedLayout: React.FC = () => (
  <p><span className="tag text-sm">Assumed</span> This is a common layout. It may be different on your piano.</p>
);

/** Nothing is saved unless the person says so; on somebody else's piano it is only used, until the page is reloaded. */
export const StringLayoutDialog: React.FC<{ piano: Session; onClose: () => void }> = ({ piano, onClose }) => {
  const stored = layoutOf(piano, piano);
  const [layout, setLayout] = useState(stored.layout);
  const [saving, setSaving] = useState(false);
  const [failed, setFailed] = useState(false);
  const updateSession = useSessionStore((s) => s.updateSession);
  const tryLayout = useSessionStore((s) => s.tryLayout);
  const save = async () => {
    if (!piano.mine) {
      tryLayout(piano, layoutFields(layout));
      onClose();
      return;
    }
    setSaving(true);
    const ok = await updateSession(piano.id, layoutFields(layout));
    setSaving(false);
    setFailed(!ok);
    if (ok) onClose();
  };
  // On the text, not on a control: Enter pressed by accident saves nothing, and a small screen opens at the top.
  const top = useRef<HTMLDivElement>(null);
  return (
    <Dialog title="Strings per note" onClose={onClose} busy={saving} unsaved={layout.singlesEnd !== stored.layout.singlesEnd || layout.pairsEnd !== stored.layout.pairsEnd} initialFocus={top} maxWidth={920}>
      <div ref={top} tabIndex={-1} className="flex flex-col gap-3 outline-none!">
        {stored.assumed ? <AssumedLayout /> : <p className="text-ink-soft">Strings you marked stay marked, even if they’re no longer in the layout.</p>}
        <StringLayoutControls range={piano} layout={layout} onChange={setLayout} />
        {failed && <p role="alert" className="font-semibold">Not saved. Try again.</p>}
        <DialogActions onCancel={onClose} onSave={() => void save()} busy={saving} saveLabel={piano.mine ? undefined : 'Use, without saving'} />
      </div>
    </Dialog>
  );
};
