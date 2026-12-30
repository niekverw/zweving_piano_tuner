/** "Overtones": how strong each overtone of a note is against the strongest one of that same note. Q-06 in docs/deviations.md. */
import type { NoteState } from '../../components/noteState';
import type { AnalysisResult, NoteMap } from '../../types';

/** How many are drawn. Number 1 is the note's own pitch. */
export const SHOWN = 12;
/** Weaker than this (dB) all looks the same: it can't be told from noise. */
export const FAINT = 40;

export interface NoteOvertones {
  note: number;
  /** dB below the strongest (0 for the strongest), numbers 1 to SHOWN; null where it wasn't measured. */
  levels: (number | null)[];
  /** The number of the strongest; it can lie above SHOWN. */
  strongest: number;
  doubtful: boolean;
}

/**
 * The levels of every note that has them. The engine stores the loudest sound near the place of each partial, on a
 * linear scale: 0 above what the recording holds, no entry where it didn't look. With an estimated pitch those places
 * are assumed, so finding hardly anything there may mean that the overtone lies elsewhere: not measured.
 */
export function overtones(results: NoteMap<AnalysisResult>, states: NoteMap<NoteState>): NoteOvertones[] {
  return Object.entries(results).flatMap(([key, r]) => {
    const note = Number(key), all = r.partials_amplitude ?? [];
    const top = Math.max(0, ...all);
    if (top === 0) return [];
    const levels = Array.from({ length: SHOWN }, (_, i) => {
      if (!all[i]) return null;
      const below = 20 * Math.log10(top / all[i]);
      return r.f0_estimated === true && below >= FAINT ? null : below;
    });
    return [{ note, levels, strongest: all.indexOf(top) + 1, doubtful: states[note] === 'doubtful' }];
  });
}

/** How much of the full shade or height a level gets: 1 for the strongest, 0 from FAINT. */
export const strength = (below: number): number => 1 - Math.min(below, FAINT) / FAINT;

export const levelWords = (below: number | null): string =>
  below === null ? 'not measured' : below === 0 ? 'the strongest' : below >= FAINT ? `${FAINT} dB or more weaker` : `${Math.round(below)} dB weaker`;

/** The comparison with the neighbors looks at this many keys on either side. */
const REACH = 4;
/** On each side at least this many of them have to count, or there is no answer. So the outer keys have none. */
const PER_SIDE = 2;
/** Two notes are only compared if they share this many overtones: with fewer, one odd overtone moves the whole note. */
const SHARED = 5;
/**
 * One overtone that differs less than this (dB) is ordinary: on the three real pianos looked at, about 9 in 10 do.
 * But that leaves about one per key that differs more, so it alone doesn't make an odd key.
 */
export const QUIET = 8;
/** A key stands out when half of its overtones or more differ this much (dB): about 1 in 8 on those pianos, none on a sampled one. */
const STANDS_OUT = 4;
/** From here (dB) a bar has its full height: 1 in 100 differs more. */
export const FULL = 16;

export interface Difference {
  /** dB stronger than in the neighbors; below 0 it's weaker. */
  by: number;
  /** The overtone itself was at the limit of FAINT, so it's weaker by this much or more. */
  orMore: boolean;
}

export interface NoteDifferences {
  note: number;
  /** Numbers 1 to SHOWN; null where it can't be compared. */
  differences: (Difference | null)[];
  /** Its tone as a whole differs from the keys around it. */
  standsOut: boolean;
  doubtful: boolean;
}

const median = (values: readonly number[]): number => {
  const v = [...values].sort((a, b) => a - b), mid = v.length >> 1;
  return v.length % 2 ? v[mid] : (v[mid - 1] + v[mid]) / 2;
};

const heard = (level: number | null): level is number => level !== null && level < FAINT;

/**
 * Each note against the keys around it. The levels count from the note's own strongest overtone, so when just that one
 * is stronger, all the others look weaker. Here each pair of notes is first put on one height by the median difference
 * over the overtones they share: then only the odd ones differ.
 * A neighbor's overtone at FAINT, not measured or of a doubtful recording doesn't count. The note itself counts as one
 * of the keys: where the tone changes from one key to the next (the edge of a sampled block), each side then agrees
 * with its own side, and no key there looks odd.
 */
export function againstNeighbors(notes: readonly NoteOvertones[]): NoteDifferences[] {
  return notes.map(({ note, levels, doubtful }) => {
    const around = notes.flatMap((n) => {
      if (n.note === note || n.doubtful || Math.abs(n.note - note) > REACH) return [];
      const apart = levels.flatMap((own, i) => { const other = n.levels[i]; return heard(own) && heard(other) ? [other - own] : []; });
      return apart.length < SHARED ? [] : [{ below: n.note < note, levels: n.levels, shift: median(apart) }];
    });
    const differences = levels.map((own, i): Difference | null => {
      if (own === null) return null;
      const found = around.flatMap(({ below, levels: other, shift }) => { const level = other[i]; return heard(level) ? [{ below, by: level - Math.min(own, FAINT) - shift }] : []; });
      const low = found.filter((f) => f.below).length;
      if (Math.min(low, found.length - low) < PER_SIDE) return null;
      const by = median([0, ...found.map((f) => f.by)]), orMore = !heard(own);
      // At the limit it can be any amount weaker, so "the same" or "stronger" can't be said.
      return orMore && by >= 0 ? null : { by, orMore };
    });
    const sizes = differences.flatMap((d) => (d ? [Math.abs(d.by)] : []));
    return { note, differences, standsOut: sizes.length >= SHARED && median(sizes) >= STANDS_OUT, doubtful };
  });
}

export const differenceWords = (d: Difference | null): string => {
  if (d === null) return 'not compared';
  const dB = Math.round(Math.abs(d.by));
  return dB === 0 && !d.orMore ? 'the same as nearby keys' : `${dB} dB ${d.orMore ? 'or more ' : ''}${d.by > 0 ? 'stronger' : 'weaker'} than nearby keys`;
};

/** How a key compares, in words, with the numbers of the overtones that differ most. */
export function differsWords({ differences, standsOut }: Pick<NoteDifferences, 'differences' | 'standsOut'>): string {
  if (differences.every((d) => d === null)) return 'Not compared';
  const numbers = (sign: number) => differences.flatMap((d, i) => (d && d.by * sign >= (standsOut ? STANDS_OUT : QUIET) ? [i + 1] : [])).join(', ');
  const stronger = numbers(1), weaker = numbers(-1);
  return [standsOut ? 'Differs from nearby keys' : 'Much like nearby keys', stronger && `stronger: ${stronger}`, weaker && `weaker: ${weaker}`].filter(Boolean).join('; ');
}
