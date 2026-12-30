import { create } from 'zustand';

interface PerPianoStore<T> {
  byPiano: Record<number, T>;
  choose: (pianoId: number, value: T) => void;
}

/**
 * Something the person chooses for each piano, remembered in this browser as `{"<piano id>": value}` under `storageKey`.
 * Stored entries that are not valid are ignored; unreadable or blocked storage means no choices.
 */
export function perPianoChoice<T>(storageKey: string, isValid: (value: unknown) => value is T) {
  const parse = (raw: string | null): Record<number, T> => {
    const out: Record<number, T> = {};
    if (!raw) return out;
    try {
      const v = JSON.parse(raw) as unknown;
      if (typeof v !== 'object' || v === null || Array.isArray(v)) return out;
      for (const [k, value] of Object.entries(v)) if (/^\d+$/.test(k) && isValid(value)) out[Number(k)] = value;
    } catch { /* unreadable: no choices */ }
    return out;
  };
  const read = (): Record<number, T> => {
    try { return parse(localStorage.getItem(storageKey)); } catch { return {}; }
  };
  const useStore = create<PerPianoStore<T>>((set, get) => ({
    byPiano: read(),
    choose: (pianoId, value) => {
      set({ byPiano: { ...get().byPiano, [pianoId]: value } });
      try { localStorage.setItem(storageKey, JSON.stringify(get().byPiano)); } catch { /* storage blocked */ }
    },
  }));
  return useStore;
}
