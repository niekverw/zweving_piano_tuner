import { create } from 'zustand';
import type { Session } from '../types';

/** What is asked or changed about a piano. The counts are what the page that opened it shows; null when not known. */
export type PianoDialog =
  | { kind: 'create' }
  | { kind: 'edit' | 'strings'; piano: Session }
  | { kind: 'unmark'; piano: Session; marked: number }
  | { kind: 'deleteRecordings'; piano: Session; recorded: number | null }
  | { kind: 'delete'; piano: Session; recorded: number | null; marked: number | null };

/** The one dialog about a piano, opened from any page (components/PianoDialogs). */
export const usePianoDialog = create<{ open: PianoDialog | null; show: (dialog: PianoDialog) => void; close: () => void }>((set) => ({
  open: null,
  show: (open) => set({ open }),
  close: () => set({ open: null }),
}));
