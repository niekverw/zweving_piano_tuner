/** The controls for how many strings each note has, and the two borders a piano stores for them. */
import type { Session } from '../types';
import { ASSUMED_LAYOUT, resolveLayout, type KeyRange, type StringCount, type StringLayout } from './strings';

/** The highest number of strings any note has. */
export function mostStrings({ singlesEnd, pairsEnd }: StringLayout, range: KeyRange): StringCount {
  return singlesEnd >= range.key_max ? 1 : pairsEnd >= range.key_max ? 2 : 3;
}

const clamp = (v: number, lo: number, hi: number) => Math.min(hi, Math.max(lo, v));

/** A change of "most strings per note", keeping what still fits and proposing the common border for what is new. */
export function withMost(layout: StringLayout, range: KeyRange, most: StringCount): StringLayout {
  const top = range.key_max;
  if (most === 1) return { singlesEnd: top, pairsEnd: top };
  // A border at the top key is where there was no such group before: propose the common one.
  const singlesEnd = clamp(layout.singlesEnd >= top ? ASSUMED_LAYOUT.singlesEnd : layout.singlesEnd, range.key_min - 1, top - 1);
  if (most === 2) return { singlesEnd, pairsEnd: top };
  return { singlesEnd, pairsEnd: clamp(layout.pairsEnd >= top ? ASSUMED_LAYOUT.pairsEnd : layout.pairsEnd, singlesEnd, top - 1) };
}

/** A new end of the single strings. Pairs that did not exist ("No pairs") stay away. */
export function withSinglesEnd(layout: StringLayout, range: KeyRange, singlesEnd: number): StringLayout {
  if (mostStrings(layout, range) === 2) return { singlesEnd, pairsEnd: range.key_max };
  const noPairs = layout.pairsEnd === layout.singlesEnd;
  return { singlesEnd, pairsEnd: noPairs ? singlesEnd : Math.max(layout.pairsEnd, singlesEnd) };
}

/** A layout after the keys changed. "None" stays none and "to the top" stays to the top; a border that falls outside moves to the edge. */
export function fitLayout(layout: StringLayout, from: KeyRange, to: KeyRange): StringLayout {
  const fit = (border: number) => border < from.key_min ? to.key_min - 1
    : border >= from.key_max ? to.key_max
    : clamp(border, to.key_min - 1, to.key_max);
  return { singlesEnd: fit(layout.singlesEnd), pairsEnd: fit(layout.pairsEnd) };
}

/** How many strings the piano has in all. */
export const stringTotal = ({ singlesEnd, pairsEnd }: StringLayout, { key_min, key_max }: KeyRange) =>
  3 * (key_max - key_min + 1) - (pairsEnd - key_min + 1) - (singlesEnd - key_min + 1);

type Stored = Pick<Session, 'single_string_max' | 'double_string_max'>;

/** The piano's own layout for these keys, or the common one, which is then `assumed`. */
export const layoutOf = (piano: Stored | null, range: KeyRange) => resolveLayout(piano?.single_string_max ?? null, piano?.double_string_max ?? null, range);
/** The two fields in which a piano keeps its layout. */
export const layoutFields = ({ singlesEnd, pairsEnd }: StringLayout) => ({ single_string_max: singlesEnd, double_string_max: pairsEnd });
