import { create } from 'zustand';
import * as api from '../api/client';
import type { ProfileList } from '../types';

interface ProfilesState {
  list: ProfileList | null;
  /** The list could not be fetched: nothing waits for it any more. */
  failed: boolean;
  /** Fetch the profile list; a failure leaves the list empty (pages then offer only the default). */
  load: () => Promise<void>;
}

/** The backend's profiles, shared by the Compare picker and the Tune target line. */
export const useProfiles = create<ProfilesState>((set) => ({
  list: null,
  failed: false,
  load: async () => {
    try { set({ list: await api.getProfiles() }); } catch { set({ failed: true }); /* no list: the default is implied */ }
  },
}));
