/**
 * How many strings each note has, and what to do with each of them at every step of the guide. The
 * drawing, the string selector, the mute sentence and the key dots all read this, so they cannot differ.
 */

/** In the order they are drawn, left to right. A missing string leaves its place empty. */
export const STRING_NAMES = ['left', 'centre', 'right'] as const;
export type StringName = (typeof STRING_NAMES)[number];

/**
 * The strings of a note with one, two or three strings, in the order they are tuned. The one place that
 * names them: a one-string note is `centre`, a pair is `left` and `right` (as the mock-up draws it).
 */
const TUNING_SEQUENCE = {
  1: ['centre'],
  2: ['left', 'right'],
  3: ['centre', 'left', 'right'],
} as const satisfies Record<number, readonly StringName[]>;

export type StringCount = keyof typeof TUNING_SEQUENCE;

/** `tune`: turn this pin. `reference`: sounding, match it. `muted`. `absent`: the note has no such string. */
export type StringRole = 'tune' | 'reference' | 'muted' | 'absent';

/**
 * The two borders, as MIDI notes: the highest note with one string and the highest with two. A border
 * equal to the one below it means there are no notes of that kind (`singlesEnd` = key_min - 1: no
 * single strings; `pairsEnd` = `singlesEnd`: no pairs; `pairsEnd` = key_max: no three-string notes).
 */
export interface StringLayout { singlesEnd: number; pairsEnd: number }

/** The keys of a piano, named as the session names them. */
export interface KeyRange { key_min: number; key_max: number }

/** What to do before playing: which strings to mute, and which one to match (null: nothing to match). */
interface MuteInstruction { mute: StringName[]; match: StringName | null }

export interface Step {
  midi: number;
  string: StringName;
  /** Position among the steps of this note, from 0. */
  index: number;
  count: StringCount;
  roles: Record<StringName, StringRole>;
  instruction: MuteInstruction;
}

/** Why a layout does not fit a keyboard, or null when it does: key_min - 1 <= singles <= pairs <= key_max. */
export function layoutProblem(layout: StringLayout, range: KeyRange): 'notWhole' | 'singlesBelowRange' | 'pairsBelowSingles' | 'pairsAboveRange' | null {
  const { singlesEnd, pairsEnd } = layout;
  if (!Number.isInteger(singlesEnd) || !Number.isInteger(pairsEnd)) return 'notWhole';
  if (singlesEnd < range.key_min - 1) return 'singlesBelowRange';
  if (pairsEnd < singlesEnd) return 'pairsBelowSingles';
  if (pairsEnd > range.key_max) return 'pairsAboveRange';
  return null;
}

/** The boundaries proposed until the piano has its own (E1 and G#2, from the mock-up). */
export const ASSUMED_LAYOUT: StringLayout = { singlesEnd: 28, pairsEnd: 44 };

const clamp = (v: number, lo: number, hi: number) => Math.min(hi, Math.max(lo, v));

/**
 * The layout to use for a piano. `assumed` is true when a border is not stored, or does not fit the keys
 * (the range was changed since): the screen then says it is a proposal.
 */
export function resolveLayout(singlesEnd: number | null, pairsEnd: number | null, range: KeyRange): { layout: StringLayout; assumed: boolean } {
  const stored = { singlesEnd: singlesEnd ?? ASSUMED_LAYOUT.singlesEnd, pairsEnd: pairsEnd ?? ASSUMED_LAYOUT.pairsEnd };
  const singles = clamp(stored.singlesEnd, range.key_min - 1, range.key_max);
  const layout = { singlesEnd: singles, pairsEnd: clamp(stored.pairsEnd, singles, range.key_max) };
  const assumed = singlesEnd === null || pairsEnd === null || layoutProblem({ singlesEnd, pairsEnd }, range) !== null;
  return { layout, assumed };
}

export function stringCount(midi: number, layout: StringLayout): StringCount {
  return midi <= layout.singlesEnd ? 1 : midi <= layout.pairsEnd ? 2 : 3;
}

/** The steps for one note, in tuning order. The first string is tuned alone; the others match it. */
export function stringsOf(midi: number, layout: StringLayout): Step[] {
  const count = stringCount(midi, layout);
  const sequence: readonly StringName[] = TUNING_SEQUENCE[count];
  return sequence.map((string, index) => {
    const reference = index === 0 ? null : sequence[0];
    const roleOf = (name: StringName): StringRole =>
      !sequence.includes(name) ? 'absent' : name === string ? 'tune' : name === reference ? 'reference' : 'muted';
    const roles = { left: roleOf('left'), centre: roleOf('centre'), right: roleOf('right') };
    return {
      midi, string, index, count, roles,
      instruction: { mute: STRING_NAMES.filter((n) => roles[n] === 'muted'), match: reference },
    };
  });
}

/** True when the string is tuned against another that sounds with it, so a beat matters. */
export function isUnisonStep(step: Step): boolean {
  return step.instruction.match !== null;
}
