import React, { useId, useRef } from 'react';
import Dialog from './Dialog';
import DialogActions from './DialogActions';

interface ConfirmDialogProps {
  title: string;
  /** Says exactly what will be lost. Shown above the buttons. */
  children: React.ReactNode;
  /** Names the action and what it removes, e.g. "Delete piano and 85 recordings". */
  confirmLabel: string;
  busy?: boolean;
  onConfirm: () => void;
  onCancel: () => void;
}

/**
 * Confirmation for a destructive action. Focus starts on Cancel, so pressing Enter by accident
 * never destroys data. The confirm button names the action instead of saying "OK".
 */
const ConfirmDialog: React.FC<ConfirmDialogProps> = ({
  title, children, confirmLabel, busy = false, onConfirm, onCancel,
}) => {
  const cancelRef = useRef<HTMLButtonElement>(null);
  const bodyId = useId();
  return (
    <Dialog title={title} onClose={onCancel} initialFocus={cancelRef} busy={busy} role="alertdialog" describedBy={bodyId} maxWidth={520}>
      <div id={bodyId} className="space-y-3 text-ink">{children}</div>
      <div className="mt-6"><DialogActions cancelRef={cancelRef} onCancel={onCancel} onSave={onConfirm} busy={busy} saveLabel={confirmLabel} busyLabel="Working…" /></div>
    </Dialog>
  );
};

export default ConfirmDialog;
