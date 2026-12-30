import { create } from 'zustand';
import { aboutKey } from '../../methods';

/** The About block someone asked for. The block opens itself, comes into view, and clears the request. */
export const useAboutTarget = create<{ key: string | null; show: (methodId: string) => void; done: () => void }>((set) => ({
  key: null,
  show: (methodId) => set({ key: aboutKey(methodId) }),
  done: () => set({ key: null }),
}));
