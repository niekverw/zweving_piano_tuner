import type { Session, SessionCreate } from '../types';
import { midiToNoteName } from '../utils/midi';
import { fitLayout, layoutFields, layoutOf, mostStrings, stringTotal } from './layoutChoice';
import type { KeyRange, StringLayout } from './strings';
import { A4_RANGE, STANDARD_A4 } from './pianoPitch';

/** The keyboards to choose from; any other range is "Other". The one place that lists them. */
export const KEY_PRESETS: readonly (KeyRange & { of?: string })[] = [
  { key_min: 21, key_max: 108 },
  { key_min: 21, key_max: 105 },
  { of: 'Yamaha CP70', key_min: 28, key_max: 100 },
];
/** The keys there can be, as the server has them. */
export const ALL_KEYS: KeyRange = KEY_PRESETS[0];

export interface PianoFormValues extends KeyRange {
  name: string;
  piano_make: string;
  piano_model: string;
  mic_notes: string;
  private: boolean;
  /** As typed: Pitch of A4 in Hz. */
  a4: string;
  /** The lowest and highest key are chosen one by one. */
  otherKeys: boolean;
  /** The piano's own strings per note, with the keys they were set for; null while nobody said what they are. */
  strings: { layout: StringLayout; range: KeyRange } | null;
  /** What is stored about them, which can be borders that do not fit the keys. */
  stored: Pick<Session, 'single_string_max' | 'double_string_max'> | null;
}

export const EMPTY_FORM: PianoFormValues = {
  name: '', piano_make: '', piano_model: '', ...ALL_KEYS, mic_notes: '', private: false, a4: String(STANDARD_A4), otherKeys: false, strings: null, stored: null,
};

export function valuesFromPiano(p: Session): PianoFormValues {
  const range = { key_min: p.key_min, key_max: p.key_max };
  const { layout, assumed } = layoutOf(p, range);
  return {
    name: p.name,
    piano_make: p.piano_make ?? '',
    piano_model: p.piano_model ?? '',
    ...range,
    mic_notes: p.mic_notes ?? '',
    private: p.private,
    a4: String(p.a4_hz),
    otherKeys: presetFor(range) === null,
    strings: assumed ? null : { layout, range },
    stored: p,
  };
}

/** The strings per note for the keys in the form. The borders follow the keys, and come back when the keys do. */
export const stringsIn = (v: PianoFormValues): { layout: StringLayout; assumed: boolean } =>
  v.strings ? { layout: fitLayout(v.strings.layout, v.strings.range, v), assumed: false } : layoutOf(v.stored, v);

export function describeStrings(v: PianoFormValues): string {
  const { layout, assumed } = stringsIn(v);
  if (assumed) return 'Assumed: common layout';
  const most = mostStrings(layout, v);
  return `${most === 1 ? '1 string per note' : `Up to ${most} strings`}, ${stringTotal(layout, v)} strings`;
}

const orNull = (s: string): string | null => (s.trim() === '' ? null : s.trim());

/**
 * The request body for both create and edit. Cleared optional fields become null, which tells the
 * server to clear them; leaving them out would keep the old value. An assumed string layout is left out:
 * only what somebody set becomes the piano's own.
 */
export function toPayload(v: PianoFormValues): SessionCreate {
  return {
    name: v.name.trim(),
    piano_make: orNull(v.piano_make),
    piano_model: orNull(v.piano_model),
    key_min: v.key_min,
    key_max: v.key_max,
    mic_notes: orNull(v.mic_notes),
    a4_hz: Number(v.a4),
    private: v.private,
    ...(v.strings && layoutFields(stringsIn(v).layout)),
  };
}

/** Returns a message for the name field, or null when the form can be sent. */
export function validate(v: PianoFormValues): string | null {
  if (v.name.trim() === '') return 'Give the piano a name.';
  if (v.name.trim().length > 255) return 'Use a name of at most 255 characters.';
  return null;
}

/** Returns a message for the pitch field, or null. */
export function validateA4(v: PianoFormValues): string | null {
  const a4 = Number(v.a4);
  return Number.isInteger(a4) && a4 >= A4_RANGE.min && a4 <= A4_RANGE.max ? null : `Use a whole number from ${A4_RANGE.min} to ${A4_RANGE.max}.`;
}

/** Said when the pitch of a piano with marked strings is changed; null when there is nothing to say. */
export function oldPitchLine(tuned: number, before: PianoFormValues, now: PianoFormValues): string | null {
  if (tuned === 0 || validateA4(now) !== null || Number(now.a4) === Number(before.a4)) return null;
  return tuned === 1 ? '1 string stays marked as tuned, to the old pitch.' : `${tuned} strings stay marked as tuned, to the old pitch.`;
}

/** Said under the choice for a private piano; null when there is nothing to add. */
export function publicLine(before: PianoFormValues, now: PianoFormValues, isNew: boolean): string | null {
  if (!now.private) return 'If you leave this off, everyone can see the piano, hear its recordings and download the measurements.';
  return isNew || before.private ? null : 'Until now it was public, so others may already have downloaded its data.';
}

/** "88 keys (A0 to C8)" */
export const describeRange = ({ key_min, key_max }: KeyRange) =>
  `${key_max - key_min + 1} keys (${midiToNoteName(key_min)} to ${midiToNoteName(key_max)})`;

/** Place in the list of the keyboard with exactly these keys, or null. */
export function presetFor({ key_min, key_max }: KeyRange): number | null {
  const i = KEY_PRESETS.findIndex((p) => p.key_min === key_min && p.key_max === key_max);
  return i < 0 ? null : i;
}

/** What a smaller keyboard leaves out, given the notes of the recordings and of the tuned strings; null when nothing. Nothing of it is deleted. */
export function outsideLine(recorded: readonly number[], tuned: readonly number[], { key_min, key_max }: KeyRange): string | null {
  const outside = (notes: readonly number[]) => notes.filter((n) => n < key_min || n > key_max).length;
  const parts = [[outside(recorded), 'recording'], [outside(tuned), 'tuned string']] as const;
  const all = parts[0][0] + parts[1][0];
  if (all === 0) return null;
  const what = parts.filter(([n]) => n > 0).map(([n, one]) => `${n} ${one}${n === 1 ? '' : 's'}`).join(' and ');
  return `${what} ${all === 1 ? 'is' : 'are'} outside these keys. ${all === 1 ? 'It’s' : 'They’re'} kept.`;
}
