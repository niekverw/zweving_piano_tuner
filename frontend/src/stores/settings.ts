import { create } from 'zustand';

const STORAGE_KEY = 'pianotuner.settings';

export const METER_STYLES = ['scope', 'strobe'] as const;
export type MeterStyle = (typeof METER_STYLES)[number];

/** The instruments on Tune, in the order of their tiles; the first is open until another is chosen. */
export const INSTRUMENTS = ['peak', 'spectrum', 'partials', 'unison', 'intervals'] as const;
export type Instrument = (typeof INSTRUMENTS)[number];

/** How long a string stays in tune before the guide marks it by itself. */
export const AUTO_MARK_MS = 3000;

export type ThemeChoice = 'system' | 'light' | 'dark';

export interface Settings {
  /** Light or dark; "system" follows the computer. Read by shared/followTheme.ts and by index.html. */
  theme: ThemeChoice;
  /** Compare: the pitch of each note as recorded is drawn over the curves. */
  compareRecorded: boolean;
  /** Recording: move to the next key after a take is saved. */
  autoAdvance: boolean;
  /** Tuning: how the live error is drawn. */
  meterStyle: MeterStyle;
  /** Tuning: the instrument open under the tiles. */
  instrument: Instrument;
  /** Tuning on a phone: the instrument in the place of the meter; null is the meter, drawn as `meterStyle` says. */
  phoneInstrument: Instrument | null;
  /** Tuning: lowest pitch confidence accepted, 0 to 1. */
  sensitivityThreshold: number;
  /** Guide: a tone when a string comes into tune. */
  tuneChime: boolean;
  /** Guide: mark a string and go on once it has stayed in tune (useGuideOptions.ts says when). */
  tuneAutoMark: boolean;
  /** Guide: move to another note that is played. */
  tuneFollowKey: boolean;
  /** Keyboard: play a note's recording when its key is pressed. */
  playOnKeyPress: boolean;
  /** Keyboard: whether shortcuts of a single character work (WCAG 2.1.4). */
  singleKeyShortcuts: boolean;
}

export const DEFAULT_SETTINGS: Settings = {
  theme: 'system',
  compareRecorded: false,
  autoAdvance: true,
  meterStyle: 'scope',
  instrument: INSTRUMENTS[0],
  phoneInstrument: null,
  sensitivityThreshold: 0.6,
  tuneChime: false,
  tuneAutoMark: false,
  tuneFollowKey: false,
  playOnKeyPress: false,
  singleKeyShortcuts: true,
};

const KEYS = Object.keys(DEFAULT_SETTINGS) as (keyof Settings)[];

const bool = (v: unknown) => (typeof v === 'boolean' ? v : undefined);

/** One check per field: the stored value when it is usable, else undefined. */
const PARSE: { [K in keyof Settings]: (v: unknown) => Settings[K] | undefined } = {
  theme: (v) => (v === 'system' || v === 'light' || v === 'dark' ? v : undefined),
  compareRecorded: bool,
  autoAdvance: bool,
  meterStyle: (v) => (v === 'scope' || v === 'strobe' ? v : v === 'arc' ? 'scope' : undefined),   // 'arc': the old dial
  instrument: (v) => INSTRUMENTS.find((i) => i === v),
  phoneInstrument: (v) => (v === null ? null : INSTRUMENTS.find((i) => i === v)),
  sensitivityThreshold: (v) => (typeof v === 'number' && v >= 0 && v <= 1 ? v : undefined),
  tuneChime: bool,
  tuneAutoMark: bool,
  tuneFollowKey: bool,
  playOnKeyPress: bool,
  singleKeyShortcuts: bool,
};

/** Read stored settings, ignoring anything that is missing or invalid. */
export function parseSettings(raw: string | null): Settings {
  const out: Record<string, unknown> = { ...DEFAULT_SETTINGS };
  if (raw) {
    try {
      const v = JSON.parse(raw) as Record<string, unknown>;
      for (const k of KEYS) {
        const parsed = PARSE[k](v[k]);
        if (parsed !== undefined) out[k] = parsed;
      }
    } catch { /* unreadable: defaults */ }
  }
  return out as unknown as Settings;
}

interface SettingsStore extends Settings {
  set: <K extends keyof Settings>(key: K, value: Settings[K]) => void;
}

function read(): Settings {
  try { return parseSettings(localStorage.getItem(STORAGE_KEY)); } catch { return { ...DEFAULT_SETTINGS }; }
}

export const useSettings = create<SettingsStore>((set, get) => ({
  ...read(),
  set: (key, value) => {
    set({ [key]: value } as Partial<Settings>);
    const stored = Object.fromEntries(KEYS.map((k) => [k, get()[k]]));
    try { localStorage.setItem(STORAGE_KEY, JSON.stringify(stored)); } catch { /* storage blocked */ }
  },
}));
