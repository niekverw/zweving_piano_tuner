import { methods, getMethod } from '../../methods';
import { perPianoChoice } from './perPianoChoice';

/** True for a method run on this piano; false for the fixed reference curve. */
const isRun = (id: string): boolean => getMethod(id)?.reference !== true;

/** Methods drawn before the user picks: the ones flagged default (recommended plus one comparison) that have a run. All of them when none does. */
export function defaultVisible(available: readonly string[]): string[] {
  const flagged = methods().filter((m) => m.default_visible && available.includes(m.id)).map((m) => m.id);
  return flagged.length > 0 ? flagged : available.filter(isRun);
}

/**
 * The methods to draw: the user's choice for this piano, limited to methods that have a run now. An empty
 * choice is a choice (nothing drawn); the default applies when there is no choice or none of it applies.
 */
export function resolveVisible(stored: readonly string[] | undefined, available: readonly string[]): string[] {
  if (stored) {
    const kept = available.filter((id) => stored.includes(id));
    if (stored.length === 0 || kept.length > 0) return kept;
  }
  return defaultVisible(available);
}

export const useCompareChoice = perPianoChoice(
  'pianotuner.compareMethods',
  (ids): ids is string[] => Array.isArray(ids) && ids.every((i) => typeof i === 'string'),
);
