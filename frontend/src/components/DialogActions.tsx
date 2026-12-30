import React from 'react';

interface Props {
  onCancel: () => void;
  /** Left out in a form, which saves by its own submit. */
  onSave?: () => void;
  busy?: boolean;
  saveLabel?: string;
  busyLabel?: string;
  cancelRef?: React.Ref<HTMLButtonElement>;
}

/** The buttons of every dialog that changes something: Cancel, then the main one at the right, on a phone too. Until that one nothing has changed. */
const DialogActions: React.FC<Props> = ({ onCancel, onSave, busy = false, saveLabel = 'Save', busyLabel = 'Saving…', cancelRef }) => (
  <div className="flex justify-end gap-2">
    <button ref={cancelRef} type="button" className="btn shrink-0" data-cancel onClick={onCancel} disabled={busy}>Cancel</button>
    <button type={onSave ? 'button' : 'submit'} className="btn btn-primary max-sm:flex-1 max-sm:whitespace-normal" onClick={onSave} disabled={busy}>{busy ? busyLabel : saveLabel}</button>
  </div>
);

export default DialogActions;
