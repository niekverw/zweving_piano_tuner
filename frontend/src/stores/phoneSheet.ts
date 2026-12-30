import { create } from 'zustand';

/** What is open over a page on a phone: the menu, or the keyboard. Its button and its content live in different parts of the page. */
interface PhoneSheet {
  open: 'more' | 'keys' | null;
  show: (sheet: 'more' | 'keys') => void;
  close: () => void;
  /** Where a page puts its own part of the menu (InPhoneMenu). */
  slot: HTMLElement | null;
  setSlot: (slot: HTMLElement | null) => void;
}

export const usePhoneSheet = create<PhoneSheet>((set) => ({
  open: null,
  show: (open) => set({ open }),
  close: () => set({ open: null }),
  slot: null,
  setSlot: (slot) => set({ slot }),
}));
