/**
 * The guided order and the one position on it: F3 to F4, up to the top, then down from E3 to the bottom,
 * all clipped to the piano's keys.
 */
import { stringsOf, type KeyRange, type Step, type StringLayout, type StringName } from './strings';

/** The first note of the guide (F3), the start of the octave that sets the temperament. */
const GUIDE_START_MIDI = 53;

/** One string of one note. */
export interface Position { midi: number; string: StringName }
export type StringKey = `${number}:${StringName}`;

export const stringKey = (p: Position): StringKey => `${p.midi}:${p.string}`;
const at = (s: Position): Position => ({ midi: s.midi, string: s.string });
const same = (a: Position, b: Position) => a.midi === b.midi && a.string === b.string;

export function noteOrder({ key_min, key_max }: KeyRange): number[] {
  // Keys wholly above F3 are all walked upwards, keys wholly below it all downwards.
  const start = Math.min(Math.max(GUIDE_START_MIDI, key_min), key_max + 1);
  const up = Array.from({ length: key_max - start + 1 }, (_, i) => start + i);
  const down = Array.from({ length: start - key_min }, (_, i) => start - 1 - i);
  return [...up, ...down];
}

/** Every step of the piano, in guided order. */
export function stepOrder(range: KeyRange, layout: StringLayout): Step[] {
  return noteOrder(range).flatMap((midi) => stringsOf(midi, layout));
}

export interface Count { done: number; total: number }
export interface Progress extends Count { notes: Map<number, Count> }

/** Counts over the strings that exist: a finished string that the layout or the range no longer has is ignored. */
export function progress(steps: readonly Step[], done: ReadonlySet<StringKey>): Progress {
  const out: Progress = { done: 0, total: steps.length, notes: new Map() };
  for (const step of steps) {
    const note = out.notes.get(step.midi) ?? { done: 0, total: 0 };
    note.total++;
    if (done.has(stringKey(step))) { note.done++; out.done++; }
    out.notes.set(step.midi, note);
  }
  return out;
}

/** The first step not done, or null when everything is. */
export function resumeStep(steps: readonly Step[], done: ReadonlySet<StringKey>): Step | null {
  return steps.find((s) => !done.has(stringKey(s))) ?? null;
}

/** Where choosing a key goes: the first string of that note not yet done, else its first string. */
export function stepForNote(steps: readonly Step[], midi: number, done: ReadonlySet<StringKey>): Step | null {
  const note = steps.filter((s) => s.midi === midi);
  return resumeStep(note, done) ?? note[0] ?? null;
}

/**
 * The step for a position. A string the note no longer has (the layout changed, or an old link) gives the
 * note's first unfinished one; a note off the keyboard gives where to resume.
 */
export function findStep(steps: readonly Step[], position: Position | null, done: ReadonlySet<StringKey>): Step | null {
  if (position === null) return resumeStep(steps, done) ?? steps[0] ?? null;
  return steps.find((s) => same(s, position)) ?? stepForNote(steps, position.midi, done) ?? findStep(steps, null, done);
}

/**
 * Next: the following string of this note (done or not, so a note can be checked through), then the next
 * unfinished step in guided order, wrapping round to those left behind. Null when there is nowhere to go.
 */
export function nextStep(steps: readonly Step[], from: Position, done: ReadonlySet<StringKey>): Step | null {
  const i = steps.findIndex((s) => same(s, from));
  if (i < 0) return findStep(steps, from, done);
  const following = steps[i + 1];
  if (following && following.midi === from.midi) return following;
  const rest = [...steps.slice(i + 1), ...steps.slice(0, i)];
  return rest.find((s) => !done.has(stringKey(s))) ?? null;
}

/** The step before this one in guided order, or null at the first. */
export function previousStep(steps: readonly Step[], from: Position): Step | null {
  const i = steps.findIndex((s) => same(s, from));
  return i > 0 ? steps[i - 1] : null;
}

/** The one position of the page, where the guided order was left, and what Back undoes. */
export interface GuideState {
  current: Position;
  /** Set while a chosen key has taken the page off the guided order: the "Continue at" place. */
  leftAt: Position | null;
  trail: ReadonlyArray<{ current: Position; leftAt: Position | null }>;
}

export type GuideAction =
  | { type: 'next' }
  | { type: 'back' }
  /** A key on the keyboard, "Switch to", or following the key played. */
  | { type: 'chooseNote'; midi: number }
  /** The string selector. */
  | { type: 'chooseString'; string: StringName }
  | { type: 'continue' };

export function guideReducer(state: GuideState, action: GuideAction, steps: readonly Step[], done: ReadonlySet<StringKey>): GuideState {
  const move = (to: Position | null, leftAt: Position | null): GuideState => {
    if (!to || same(to, state.current)) return state;
    // Once on the note where the order was left, there is nothing to continue to.
    const left = leftAt && leftAt.midi !== to.midi ? at(leftAt) : null;
    return { current: at(to), leftAt: left, trail: [...state.trail, { current: state.current, leftAt: state.leftAt }] };
  };
  switch (action.type) {
    case 'next':
      return move(nextStep(steps, state.current, done), state.leftAt);
    case 'back': {
      const last = state.trail[state.trail.length - 1];
      if (last) return { ...last, trail: state.trail.slice(0, -1) };
      const previous = previousStep(steps, state.current);
      return previous ? { ...state, current: at(previous) } : state;
    }
    case 'chooseNote':
      if (action.midi === state.current.midi) return state;
      return move(stepForNote(steps, action.midi, done), state.leftAt ?? state.current);
    case 'chooseString':
      return move(steps.find((s) => s.midi === state.current.midi && s.string === action.string) ?? null, state.leftAt);
    case 'continue':
      return state.leftAt ? move(findStep(steps, state.leftAt, done), null) : state;
  }
}
