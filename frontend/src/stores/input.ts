import { create } from 'zustand';
import { DEFAULT_SELECTION, type ChannelChoice, type InputInfo, type InputSelection } from '../audio/mic';

const STORAGE_KEY = 'pianotuner.input';

interface InputDevice { deviceId: string; label: string }

interface Saved extends InputSelection { label: string | null }

function load(): Saved {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (raw) {
      const v = JSON.parse(raw) as Partial<Saved>;
      const channel: ChannelChoice = v.channel === '1' || v.channel === '2' ? v.channel : 'mix';
      return { deviceId: typeof v.deviceId === 'string' ? v.deviceId : null, channel, label: typeof v.label === 'string' ? v.label : null };
    }
  } catch { /* unreadable: use the default */ }
  return { ...DEFAULT_SELECTION, label: null };
}

function save(s: Saved) {
  try { localStorage.setItem(STORAGE_KEY, JSON.stringify(s)); } catch { /* storage may be blocked */ }
}

interface InputStore {
  devices: InputDevice[];
  /** The choice that will be used the next time the microphone starts. Remembered across visits. */
  selection: InputSelection;
  savedLabel: string | null;
  /** The input that is open right now, or null. */
  active: InputInfo | null;
  /** Plain-words message about a missing or unplugged input. Never cleared by switching silently. */
  notice: string | null;
  /** A take is being recorded right now (drives the REC light). */
  recording: boolean;
  setRecording: (on: boolean) => void;

  select: (sel: InputSelection) => void;
  refreshDevices: () => Promise<void>;
  setActive: (info: InputInfo | null) => void;
  /** The open input stopped delivering sound (unplugged). */
  inputLost: () => void;
}

/** A remembered device that is not in the list, or null when it is present or labels are still hidden. */
export function missingMessage(selection: InputSelection, devices: InputDevice[], savedLabel: string | null): string | null {
  if (!selection.deviceId) return null;
  // Labels are empty until the user has granted permission once: then we cannot tell.
  if (devices.length === 0 || devices.every((d) => d.label === '')) return null;
  if (devices.some((d) => d.deviceId === selection.deviceId)) return null;
  const name = savedLabel ? `“${savedLabel}”` : 'The input you chose';
  return `${name} isn’t connected. Connect it or choose another input.`;
}

export const useInputStore = create<InputStore>((set, get) => {
  const saved = load();
  return {
    devices: [],
    selection: { deviceId: saved.deviceId, channel: saved.channel },
    savedLabel: saved.label,
    active: null,
    notice: null,
    recording: false,
    setRecording: (on) => set({ recording: on }),

    select: (sel) => {
      const label = sel.deviceId ? (get().devices.find((d) => d.deviceId === sel.deviceId)?.label ?? get().savedLabel) : null;
      save({ ...sel, label });
      set({ selection: sel, savedLabel: label, notice: missingMessage(sel, get().devices, label) });
    },

    refreshDevices: async () => {
      if (typeof navigator === 'undefined' || !navigator.mediaDevices?.enumerateDevices) return;
      let list: MediaDeviceInfo[];
      try { list = await navigator.mediaDevices.enumerateDevices(); } catch { return; }
      const devices = list.filter((d) => d.kind === 'audioinput' && d.deviceId !== '').map((d) => ({ deviceId: d.deviceId, label: d.label }));
      const { selection, savedLabel, active } = get();
      let notice = missingMessage(selection, devices, savedLabel);
      // The input that is open vanished from the list: it was unplugged.
      if (!notice && active?.deviceId && devices.length > 0 && devices.some((d) => d.label !== '') && !devices.some((d) => d.deviceId === active.deviceId)) {
        notice = `The input “${active.label}” was disconnected. Choose an input, then press Start mic again.`;
      }
      set({ devices, notice });
    },

    setActive: (info) => {
      set({ active: info });
      if (info?.deviceId) {
        const { selection } = get();
        if (selection.deviceId === info.deviceId && get().savedLabel !== info.label) {
          save({ ...selection, label: info.label });
          set({ savedLabel: info.label });
        }
      }
    },

    inputLost: () => {
      const a = get().active;
      set({ notice: `The input${a ? ` “${a.label}”` : ''} stopped. Check that it is connected, then press Start mic again.` });
    },
  };
});

let listening = false;
/** Keep the device list fresh when something is plugged in or out. Safe to call more than once. */
export function watchDevices(): void {
  if (listening || typeof navigator === 'undefined' || !navigator.mediaDevices?.addEventListener) return;
  listening = true;
  navigator.mediaDevices.addEventListener('devicechange', () => { void useInputStore.getState().refreshDevices(); });
}
