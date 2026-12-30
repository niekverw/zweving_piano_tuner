/**
 * The keys that the app marks to record first, on your own piano while it has no curve: enough for a curve over the whole
 * keyboard (docs/deviations.md, MB-13). Only what to record next is decided here; the engine decides whether there is a curve.
 */
import type { AnalysisResult, KeyStatus, NoteMap, Session } from '../types';

type Keys = Pick<Session, 'key_min' | 'key_max'>;

const LOWEST = 24, COUNT = 12;
/** Asked for after that, one at a time, while there are too few usable notes: A3, A4, A2, A5, A1. */
const EXTRA = [57, 69, 45, 81, 33];
/** What the curve needs: `min_notes`, and `min_bass_notes` of them below middle C (a test compares them with the engine's). */
export const NEEDED = { notes: 8, bass: 3 };
const MIDDLE_C = 60;

/** The twelve lowest C's and F's from C1 up: C1 to F6, or F1 to C7 on a piano that starts at E1. Fewer on a short keyboard. */
export const markedKeys = ({ key_min, key_max }: Keys): number[] =>
  Array.from({ length: Math.max(0, key_max - Math.max(key_min, LOWEST) + 1) }, (_, i) => Math.max(key_min, LOWEST) + i)
    .filter((m) => m % 12 === 0 || m % 12 === 5).slice(0, COUNT);

export interface FirstKeys {
  /** Every key asked for so far. */
  keys: number[];
  /** Those without a recording, low to high. */
  left: number[];
  /** The key asked for because too few recordings were usable. */
  extra: number | null;
  /** All recorded and measured, and enough notes usable: the curve can be calculated. Stays so while other keys are being measured. */
  ready: boolean;
  /** Everything was asked for, and still too few are usable. */
  tooFew: boolean;
  /** Somebody chose to record all keys: none is marked or asked for. */
  all: boolean;
}

interface FirstKeysInput {
  piano: Keys & Pick<Session, 'mine'>;
  statuses: NoteMap<KeyStatus>;
  /** Null where the stiffness isn't known: then every note that is OK counts as usable. */
  results: NoteMap<Pick<AnalysisResult, 'B'>> | null;
  hasCurve: boolean;
  /** The engine found too few usable notes in the recordings as they are now. */
  refused?: boolean;
  /** Record all keys instead of the marked ones. */
  all?: boolean;
}

/** Null when nothing is marked: once there is a curve, on somebody else's piano, and for who records in an order of their own. */
export function firstKeys({ piano, statuses, results, hasCurve, refused = false, all: recordAll = false }: FirstKeysInput): FirstKeys | null {
  if (!piano.mine || hasCurve) return null;
  const recorded = (m: number) => statuses[m] !== undefined;
  const marked = markedKeys(piano);
  const left = marked.filter((m) => !recorded(m));
  const unmarked = { keys: [], left: [], extra: null, ready: false, tooFew: false, all: true };
  if (recordAll && left.length > 0) return unmarked;
  if (left.length > 0) {
    const own = Object.keys(statuses).map(Number).filter((m) => !marked.includes(m) && !EXTRA.includes(m)).length;
    // One key beside the marks can be a slip.
    return own > marked.length - left.length + 1 ? null : { keys: marked, left, extra: null, ready: false, tooFew: false, all: false };
  }
  const extras = EXTRA.filter((m) => m >= piano.key_min && m <= piano.key_max);
  const keys = [...marked, ...extras.filter(recorded)];
  const all = Object.keys(statuses).map(Number);
  const busy = all.filter((m) => (statuses[m] !== 'done' && statuses[m] !== 'suspect') || (results !== null && results[m] === undefined));
  const waiting = recordAll ? unmarked : { keys, left, extra: null, ready: false, tooFew: false, all: false };
  if (busy.some((m) => keys.includes(m))) return waiting;
  const usable = all.filter((m) => statuses[m] === 'done' && (results === null || (results[m]?.B ?? null) !== null));
  const bassShort = usable.filter((m) => m < MIDDLE_C).length < NEEDED.bass;
  if (!refused && !bassShort && usable.length >= NEEDED.notes) return { ...waiting, ready: true };
  if (busy.length > 0) return waiting;
  if (recordAll) return { ...waiting, tooFew: true };
  // With enough notes but too few in the bass, only a bass note helps.
  const extra = extras.find((m) => !recorded(m) && (m < MIDDLE_C || !bassShort || usable.length < NEEDED.notes)) ?? null;
  return extra === null ? { ...waiting, tooFew: true } : { ...waiting, keys: [...keys, extra], left: [extra], extra };
}

interface SavedTake {
  midi: number;
  /** The key already had a recording. */
  redone: boolean;
  /** Tried on somebody else's piano: nothing is stored, so nothing can be recorded over. */
  trial: boolean;
}

/**
 * The key to go to after a recording; null to stay. From a marked key the next marked one, unless somebody goes up key by
 * key. After the last of them it stays until the measurements say whether an extra key is needed (useRecordPage goes on then).
 * Who records over existing recordings goes on to the next key up; after a new one it is the next key without a recording.
 */
export function keyAfter({ midi, redone, trial }: SavedTake, first: FirstKeys | null, piano: Keys, statuses: NoteMap<KeyStatus>): number | null {
  if (trial) return midi + 1;
  if (first?.keys.includes(midi)) {
    const marked = nextMarked(first, midi);
    if (statuses[midi - 1] === undefined || (marked === null && !redone)) return marked;
  }
  return redone && midi < piano.key_max ? midi + 1 : nextFree(piano, statuses, midi);
}

/** The keys without a recording, low to high. */
export const freeKeys = ({ key_min, key_max }: Keys, statuses: NoteMap<KeyStatus>): number[] =>
  Array.from({ length: key_max - key_min + 1 }, (_, i) => key_min + i).filter((m) => statuses[m] === undefined);

/** The next key above this one without a recording, else the lowest; null when there is no other. */
export function nextFree(piano: Keys, statuses: NoteMap<KeyStatus>, from: number | null): number | null {
  return nextOf(freeKeys(piano, statuses), from);
}

/** The next marked key above this one without a recording, else the lowest. */
export const nextMarked = ({ left }: FirstKeys, from: number | null): number | null => nextOf(left, from);

function nextOf(keys: number[], from: number | null): number | null {
  const others = keys.filter((m) => m !== from);
  return others.find((m) => from === null || m > from) ?? others[0] ?? null;
}
