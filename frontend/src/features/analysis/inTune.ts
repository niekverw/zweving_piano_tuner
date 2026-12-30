/**
 * "In tune?": which notes are out of tune, by their own strings or against the notes around them. Rules and numbers:
 * Q-05 in docs/deviations.md.
 */
import type { NoteMap, ProfileInfo, TuningRun } from '../../types';
import { quantile } from './compareData';
import { stringsApartText } from '../../shared/stringsApart';
import type { Dot } from './chartMath';

/** A note counts as out of tune from this many cents, the smallest gap between strings the engine reports. */
export const LIMIT = 5;
/** C2. Below it, a fault can't be told from the curve. */
export const LOWEST_CHECKED = 36;
/** A fourth, a fifth and an octave, down and up. */
const INTERVALS = [-12, -7, -5, 5, 7, 12];
const MIN_INTERVALS = 3;
/** With fewer notes checked, finding nothing says nothing about the piano. */
export const MIN_CHECKED = 12;

type Curve = Readonly<Record<number, number>>;
export type Cause = 'strings' | 'around';

export interface NoteCheck {
  note: number;
  /** Cents between two of its strings; null when nothing was noticed. */
  strings: number | null;
  /** Cents too high (above zero) or too low for its octaves, fifths and fourths; null when that wasn't checked. */
  around: number | null;
  /** Why it is out of tune; its own strings come first. */
  cause: Cause | null;
  /** The height of its bar: the larger of the two. */
  cents: number;
}

const median = (values: readonly number[]) => quantile([...values].sort((a, b) => a - b), 0.5);

/**
 * How far each note is out of tune against the notes around it: for every interval, how far the recorded distance falls
 * outside what the curves ask, and of those the median, so that one bad note doesn't blame its neighbors.
 */
function aroundNotes(dots: readonly Dot[], curves: readonly Curve[]): NoteMap<number> {
  const pitch = new Map(dots.filter((d) => d.kind === 'measured' && d.note >= LOWEST_CHECKED).map((d) => [d.note, d.value]));
  const out: NoteMap<number> = {};
  for (const [note, value] of pitch) {
    const off = INTERVALS.flatMap((step) => {
      const other = pitch.get(note + step);
      const asked = curves.filter((c) => c[note] !== undefined && c[note + step] !== undefined).map((c) => c[note] - c[note + step]);
      if (other === undefined || asked.length === 0) return [];
      const distance = value - other;
      return [distance - Math.min(Math.max(distance, Math.min(...asked)), Math.max(...asked))];
    });
    if (off.length >= MIN_INTERVALS) out[note] = median(off);
  }
  return out;
}

/** The notes that were checked, low to high. `apart`: cents between two strings, where they differ. */
export function checkNotes(dots: readonly Dot[], curves: readonly Curve[], apart: NoteMap<number>): NoteCheck[] {
  const around = aroundNotes(dots, curves);
  return [...new Set([...Object.keys(around), ...Object.keys(apart)].map(Number))].sort((a, b) => a - b).map((note) => {
    const strings = apart[note] ?? null, off = around[note] ?? null;
    return { note, strings, around: off, cause: strings !== null ? 'strings' : Math.abs(off ?? 0) >= LIMIT ? 'around' : null, cents: Math.max(strings ?? 0, Math.abs(off ?? 0)) };
  });
}

/**
 * The curves of the fit to check with, and the stretches still to calculate. The check needs the least and the most
 * stretch, with or without even bass: what lies between them is then no fault. A curve from before some notes were
 * recorded again still counts; one made with other settings doesn't.
 */
export function stretchCurves(all: readonly ProfileInfo[], runOf: (name: string) => TuningRun | undefined): { curves: Curve[]; missing: ProfileInfo[] } {
  const current = (p: ProfileInfo) => { const run = runOf(p.name); return run?.out_of_date === true ? undefined : run?.deviations_json ?? undefined; };
  const plain = all.filter((p) => !p.variant_of);
  const ends = plain.length < 2 ? [] : [plain[0], plain[plain.length - 1]];
  return {
    curves: all.map(current).filter((c) => c !== undefined),
    missing: ends.filter((end) => !all.some((p) => (p === end || p.variant_of === end.name) && current(p))),
  };
}

/** The recorded notes against one curve, without what the whole piano is off (`offset`, cents). */
export function againstCurve(dots: readonly Dot[], curve: Curve): { dots: Dot[]; offset: number } {
  const off = dots.filter((d) => curve[d.note] !== undefined).map((d) => ({ ...d, value: d.value - curve[d.note] }));
  const measured = off.filter((d) => d.kind === 'measured');
  // C3 to C6: the bass and the top stray further.
  const middle = measured.filter((d) => d.note >= 48 && d.note <= 84);
  const from = middle.length >= MIN_CHECKED ? middle : measured;
  const offset = from.length === 0 ? 0 : median(from.map((d) => d.value));
  return { dots: off.map((d) => ({ ...d, value: d.value - offset })), offset };
}

/** The answer over the bars, and what to do when too little could be checked. */
export function answer(checks: readonly NoteCheck[]): { text: string; advice: string | null } {
  const bad = checks.filter((c) => c.cause).length;
  const few = checks.length < MIN_CHECKED;
  return {
    text: bad > 0 ? `${bad} ${bad === 1 ? 'note' : 'notes'} out of tune` : few ? 'Too few notes to tell' : 'No out-of-tune notes found',
    advice: few ? 'Record more notes next to each other, for example every key from C3 to C5. Each note is checked against its octaves, fifths and fourths.' : null,
  };
}

/** What the bar at the foot says of a note under "In tune?". */
export interface NoteVerdict { word: string; sentence: string | null }

const NOT_COMPARED = 'Fewer than three of its octaves, fifths and fourths have a usable recording to compare it with.';

/** `check` is undefined for a note that wasn't checked; `recording` is what is wrong with its recording, if anything. */
export function noteVerdict(note: number, check: NoteCheck | undefined, recording: { passed: boolean; estimated: boolean; sentence: string | null }): NoteVerdict {
  if (check?.cause === 'strings') return { word: 'Out of tune', sentence: stringsApartText(check.strings!) };
  if (check?.cause === 'around') return { word: 'Out of tune', sentence: `This note is about ${Math.round(check.cents)} cents too ${check.around! > 0 ? 'high' : 'low'} for its octaves, fifths and fourths.` };
  if (check) return { word: 'Nothing found', sentence: null };
  return {
    word: 'Not checked',
    sentence: !recording.passed ? recording.sentence
      : note < LOWEST_CHECKED ? 'Notes below C2 aren’t checked, because the curve isn’t certain enough there.'
      : recording.estimated ? 'Its pitch is only estimated.' : NOT_COMPARED,
  };
}
