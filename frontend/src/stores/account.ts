import { create } from 'zustand';
import * as api from '../api/client';
import { useSessionStore } from './session';

/** What the account dialog is open for. */
type AccountDialog =
  | { kind: 'signIn'; reason: string | null; then: (() => void) | null }
  | { kind: 'password' }
  | null;

interface AccountStore {
  /** Null: not signed in. Undefined until the server has said so. */
  username: string | null | undefined;
  dialog: AccountDialog;
  load: () => Promise<void>;
  /** Ask to sign in, saying why; `then` is what the person was doing, and goes on after it. */
  askToSignIn: (reason?: string, then?: () => void) => void;
  askNewPassword: () => void;
  closeDialog: () => void;
  /** These throw an ApiError with a sentence for the person. */
  signIn: (username: string, password: string) => Promise<void>;
  signUp: (username: string, password: string) => Promise<void>;
  signOut: () => Promise<void>;
}

export const useAccount = create<AccountStore>((set, get) => {
  const enter = async (request: Promise<{ username: string | null }>) => {
    const { username } = await request;
    const { dialog } = get();
    set({ username, dialog: null });
    void useSessionStore.getState().accountChanged(true);
    if (dialog?.kind === 'signIn') dialog.then?.();
  };
  return {
    username: undefined,
    dialog: null,
    load: async () => {
      try { set({ username: (await api.getMe()).username }); } catch { set({ username: null }); }
    },
    askToSignIn: (reason, then) => {
      if (get().dialog === null) set({ dialog: { kind: 'signIn', reason: reason ?? null, then: then ?? null } });
    },
    askNewPassword: () => set({ dialog: { kind: 'password' } }),
    closeDialog: () => set({ dialog: null }),
    signIn: (username, password) => enter(api.signIn(username, password)),
    signUp: (username, password) => enter(api.signUp(username, password)),
    signOut: async () => {
      await api.signOut();
      set({ username: null });
      void useSessionStore.getState().accountChanged(false);
    },
  };
});

// The session ended while somebody was working: what failed stays on screen with its own Try again.
api.onSignedOut(() => {
  const { username, askToSignIn } = useAccount.getState();
  useAccount.setState({ username: null, dialog: null });
  askToSignIn(username ? 'You’ve been signed out. Sign in, then try again. What’s on the screen stays.' : 'Sign in to save.');
});
