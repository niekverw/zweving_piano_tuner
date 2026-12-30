import React, { useId, useState } from 'react';
import Dialog from './Dialog';
import DialogActions from './DialogActions';
import FieldError from './FieldError';
import TextButton from './TextButton';
import { changePassword, errorMessage } from '../api/client';
import { useAccount } from '../stores/account';

const PASSWORD_RULE = 'At least 6 characters.';

interface TextFieldProps extends Omit<React.InputHTMLAttributes<HTMLInputElement>, 'onChange'> {
  label: string;
  hint?: string;
  onChange: (value: string) => void;
}

const TextField: React.FC<TextFieldProps> = ({ label, hint, onChange, ...input }) => {
  const id = useId();
  return (
    <div className="flex flex-col gap-1">
      <label htmlFor={id} className="font-medium">{label}</label>
      <input id={id} required aria-describedby={hint ? `${id}-hint` : undefined} onChange={(e) => onChange(e.target.value)} {...input} />
      {hint && <p id={`${id}-hint`} className="text-sm text-ink-soft">{hint}</p>}
    </div>
  );
};

/** Sends a form once at a time, and keeps what the server said when it refused. */
function useSending(send: () => Promise<void>) {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (busy) return;
    setBusy(true);
    setError(null);
    try { await send(); } catch (failure) { setError(errorMessage(failure)); } finally { setBusy(false); }
  };
  return { busy, error, setError, submit };
}

/** Sign in, or create an account: one form, so that what was typed stays when somebody chose the wrong one. */
const SignInDialog: React.FC<{ reason: string | null; onClose: () => void }> = ({ reason, onClose }) => {
  const { signIn, signUp } = useAccount.getState();
  const [creating, setCreating] = useState(false);
  const [username, setUsername] = useState('');
  const [password, setPassword] = useState('');
  const { busy, error, setError, submit } = useSending(() => (creating ? signUp : signIn)(username, password));
  const title = creating ? 'Create account' : 'Sign in';
  return (
    <Dialog title={title} onClose={onClose} busy={busy} maxWidth={440}>
      <form onSubmit={(e) => void submit(e)} className="flex flex-col gap-4">
        {reason && <p>{reason}</p>}
        <TextField
          label="Username" name="username" autoComplete="username" autoCapitalize="none" spellCheck={false}
          value={username} onChange={setUsername} hint={creating ? '3 to 30 characters: letters a to z, numbers, and _ . -' : undefined}
        />
        <TextField
          key={title} label="Password" name="password" type="password" autoComplete={creating ? 'new-password' : 'current-password'}
          value={password} onChange={setPassword} hint={creating ? PASSWORD_RULE : undefined}
        />
        {error && <FieldError role="alert">{error}</FieldError>}
        <DialogActions onCancel={onClose} busy={busy} busyLabel="One moment…" saveLabel={title} />
        <div className="flex flex-col gap-3 border-t pt-4 text-sm text-ink-soft">
          <p>
            {creating ? 'Have an account? ' : 'No account yet? '}
            <TextButton onClick={() => { setCreating(!creating); setError(null); }}>{creating ? 'Sign in' : 'Create account'}</TextButton>
          </p>
          <p>{creating ? 'Keep your password safe. We can’t e-mail you a new one.' : 'Forgot your password? Ask whoever runs this site.'}</p>
        </div>
      </form>
    </Dialog>
  );
};

const PasswordDialog: React.FC<{ username: string; onClose: () => void }> = ({ username, onClose }) => {
  const [current, setCurrent] = useState('');
  const [next, setNext] = useState('');
  const [done, setDone] = useState(false);
  const { busy, error, submit } = useSending(async () => { await changePassword(current, next); setDone(true); });
  return (
    <Dialog title="Change password" onClose={onClose} busy={busy} maxWidth={440}>
      {done ? (
        <div className="flex flex-col gap-4">
          <p role="status">Password changed. You’re signed out in every other browser.</p>
          <button type="button" className="btn btn-primary self-end" onClick={onClose} autoFocus>Close</button>
        </div>
      ) : (
        <form onSubmit={(e) => void submit(e)} className="flex flex-col gap-4">
          {/* For password managers: whose password this is. */}
          <input type="text" name="username" autoComplete="username" value={username} readOnly hidden />
          <TextField label="Current password" name="current-password" type="password" autoComplete="current-password" value={current} onChange={setCurrent} />
          <TextField label="New password" name="new-password" type="password" autoComplete="new-password" value={next} onChange={setNext} hint={PASSWORD_RULE} />
          {error && <FieldError role="alert">{error}</FieldError>}
          <DialogActions onCancel={onClose} busy={busy} saveLabel="Change password" />
        </form>
      )}
    </Dialog>
  );
};

/** The one place for signing in and the password, opened from anywhere through the account store. */
const AccountDialog: React.FC = () => {
  const dialog = useAccount((s) => s.dialog);
  const username = useAccount((s) => s.username);
  const close = useAccount((s) => s.closeDialog);
  if (dialog?.kind === 'signIn') return <SignInDialog reason={dialog.reason} onClose={close} />;
  if (dialog?.kind === 'password' && username) return <PasswordDialog username={username} onClose={close} />;
  return null;
};

export default AccountDialog;
