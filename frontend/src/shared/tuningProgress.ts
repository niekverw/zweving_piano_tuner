/** Which strings of a piano are tuned, counted over the strings its layout has. The header, the keys and the guide all read this. */
import type { NoteMap, Session, StringTuning } from '../types';
import { progress, stepOrder, stringKey, type StringKey } from './guideOrder';
import { resolveLayout, type Step } from './strings';

/** The piano's steps in guided order; `assumed` while its string borders are not confirmed. */
export function pianoSteps(piano: Pick<Session, 'key_min' | 'key_max' | 'single_string_max' | 'double_string_max'>) {
  const { layout, assumed } = resolveLayout(piano.single_string_max ?? null, piano.double_string_max ?? null, piano);
  return { steps: stepOrder(piano, layout), layout, assumed };
}

/** Which string a mark is for: all that counting needs of it. */
type Mark = Pick<StringTuning, 'midi_note' | 'string'>;

export const markedStrings = (marks: readonly Mark[]): ReadonlySet<StringKey> =>
  new Set(marks.map((m) => stringKey({ midi: m.midi_note, string: m.string })));

/** Strings marked, over the strings the piano's layout has: a mark for a string it no longer has does not count. */
export const tuningProgress = (piano: Parameters<typeof pianoSteps>[0], marks: readonly Mark[]) =>
  progress(pianoSteps(piano).steps, markedStrings(marks));

/** Per note how many of its strings are marked, for the keys and their legend. */
export function noteProgress(steps: readonly Step[], done: ReadonlySet<StringKey>): NoteMap<{ tuned: number; total: number }> {
  return Object.fromEntries([...progress(steps, done).notes].map(([midi, n]) => [midi, { tuned: n.done, total: n.total }]));
}
