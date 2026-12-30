import { create } from 'zustand';

export type SettingsSection = 'microphone' | 'tuning' | 'recording' | 'keyboard';

/** Whether Settings is open, and where: an object of its own for every request, so that asking again goes there again. */
export const useSettingsPanel = create<{ open: { at: SettingsSection | null } | null; show: (at: SettingsSection | null) => void; close: () => void }>((set) => ({
  open: null,
  show: (at) => set({ open: { at } }),
  close: () => set({ open: null }),
}));
