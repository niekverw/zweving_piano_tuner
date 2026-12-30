import { errorMessage } from '../api/client';
import { useAccount } from '../stores/account';
import { useSessionStore } from '../stores/session';

/** What somebody can do about their account, for the menu in the header and the one on a phone. */
export function useAccountActions(): { label: string; onSelect: () => void }[] {
  const { username, askToSignIn, askNewPassword, signOut } = useAccount();
  const setError = useSessionStore((s) => s.setError);
  if (username === undefined) return [];
  if (username === null) return [{ label: 'Sign in', onSelect: () => askToSignIn() }];
  return [
    { label: 'Change password', onSelect: askNewPassword },
    { label: 'Sign out', onSelect: () => { signOut().catch((e: unknown) => setError(`You couldn’t be signed out. ${errorMessage(e)}`)); } },
  ];
}
