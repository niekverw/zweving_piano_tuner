/** Two strings of one note at different pitches (engine Q-02), as Record and Analyze tell it. */
import { checkState, type NoteState } from '../components/noteState';
import type { AnalysisResult, Session } from '../types';
import { layoutOf } from './layoutChoice';
import { stringCount } from './strings';

/**
 * Whole cents between two strings of a passed note; null when nothing was noticed. The measurement can also see double
 * partials where there is one string, so a note that has one in the piano's own layout never counts. An assumed layout
 * decides nothing.
 */
export function stringsApart(midi: number, result: Pick<AnalysisResult, 'unison_split_cents'> | undefined, state: NoteState | undefined, piano: Session | null): number | null {
  const gap = result?.unison_split_cents ?? null;
  if (gap === null || !state || checkState(state) !== 'passed' || !piano) return null;
  const { layout, assumed } = layoutOf(piano, piano);
  return !assumed && stringCount(midi, layout) === 1 ? null : Math.round(gap);
}

export const stringsApartText = (cents: number): string =>
  `Two strings of this note are about ${cents} cents apart, so it sounds out of tune by itself. Tune them to each other, or record one string alone.`;
