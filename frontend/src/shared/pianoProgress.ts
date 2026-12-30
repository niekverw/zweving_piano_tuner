import { formatDate, parseServerDate } from '../utils/format';
import type { AnalysisResult, KeyStatus, NoteMap, Session } from '../types';
import { notMeasuredNotes } from '../components/noteState';
import type { FirstKeys } from './firstKeys';

export interface PianoProgress {
  /** Number of keys in the piano's range. */
  total: number;
  /** Notes with a recording, whatever its state. */
  recorded: number;
  passed: number;
  /** Red: recorded and measured, but doubtful. */
  doubtful: number;
  /** Grey: recorded, but no pitch could be measured. Counted apart from doubtful, as on the keyboard. */
  notMeasured: number;
  analysing: number;
  /** Lowest doubtful note, so "Record again" can open straight on it. */
  firstDoubtful: number | null;
  /** True when the numbers come from the cheap counts only (no per-note map). */
  approximate: boolean;
}

export function keyCount(piano: Pick<Session, 'key_min' | 'key_max'>): number {
  return piano.key_max - piano.key_min + 1;
}

/** Progress from the per-note status map (one small request per piano). */
export function progressFromStatuses(
  piano: Pick<Session, 'key_min' | 'key_max'>,
  statuses: NoteMap<KeyStatus>,
  results: NoteMap<Pick<AnalysisResult, 'f0_hz'>> = {},
  /** False while the pitches are still loading: red and grey keys cannot be told apart yet, so no split is claimed. */
  resultsKnown = true,
): PianoProgress {
  let recorded = 0, passed = 0, doubtful = 0, analysing = 0, notMeasured = 0;
  const unmeasured = notMeasuredNotes(statuses, results);
  let firstDoubtful: number | null = null;
  for (const [noteStr, status] of Object.entries(statuses)) {
    const note = Number(noteStr);
    if (note < piano.key_min || note > piano.key_max) continue;
    recorded++;
    if (status === 'done') passed++;
    else if (status === 'suspect' && unmeasured.has(note)) notMeasured++;
    else if (status === 'suspect') {
      doubtful++;
      if (firstDoubtful === null || note < firstDoubtful) firstDoubtful = note;
    } else analysing++;
  }
  return resultsKnown
    ? { total: keyCount(piano), recorded, passed, doubtful, notMeasured, analysing, firstDoubtful, approximate: false }
    : { total: keyCount(piano), recorded, passed, doubtful: doubtful + notMeasured, notMeasured: 0, analysing, firstDoubtful, approximate: true };
}

/** Progress from the counts on the piano itself, when the per-note map is not available. */
export function progressFromCounts(piano: Session): PianoProgress | null {
  if (piano.recorded_count === undefined || piano.recorded_count === null) return null;
  const recorded = piano.recorded_count;
  const doubtful = piano.suspect_count ?? 0;
  return {
    total: keyCount(piano), recorded, passed: Math.max(0, recorded - doubtful), doubtful,
    notMeasured: 0, analysing: 0, firstDoubtful: null, approximate: true,
  };
}

export interface PianoAction {
  label: string;
  /** Path, with the note to open on when there is one. */
  to: string;
}

export const TRY_LINE = 'Try anything: nothing is saved';

/**
 * What to do next with a piano: the buttons, the main one first, and the line under its keys. Both come from here, so
 * they cannot contradict each other. With a curve to tune to (`tunable`) the main button is always tuning, and no line
 * asks for more recording. Without one: record the marked keys (`first`), or every key in an order of one's own, then
 * compare, where the curves are calculated; doubtful or gray keys do not hold that up. `marked`: strings marked as tuned,
 * undefined when not known.
 */
export function pianoNext(
  piano: Pick<Session, 'id' | 'mine'>, p: PianoProgress | null, tunable: boolean, marked: number | undefined, first: FirstKeys | null = null,
): { actions: PianoAction[]; line: string | null } {
  const base = `/pianos/${piano.id}`;
  const own = piano.mine === true;
  const recorded = p?.recorded ?? 0;
  const complete = p !== null && recorded >= p.total;
  const more = { label: 'Continue recording', to: `${base}/record` };
  const compare = { label: 'Analyze curves', to: `${base}/analysis` };
  // Red keys of your own piano. From the cheap counts, red and gray are not told apart, so no number is claimed.
  const again = own && p !== null && p.doubtful > 0 ? {
    label: p.approximate ? 'Record notes again' : `Record ${p.doubtful} ${p.doubtful === 1 ? 'note' : 'notes'} again`,
    to: `${base}/record${p.firstDoubtful !== null ? `?note=${p.firstDoubtful}` : ''}`,
  } : null;
  const line = (text: string) => (own ? text : TRY_LINE);
  if (tunable) {
    const label = !own ? 'Try tuning' : marked === 0 ? 'Start tuning' : 'Continue tuning';
    return { actions: [{ label, to: `${base}/tune` }, again ?? (complete ? compare : more)], line: own ? null : TRY_LINE };
  }
  const waiting = p?.approximate ? 'Checking the notes…'
    : p && p.analysing > 0 ? `Analyzing ${p.analysing} ${p.analysing === 1 ? 'note' : 'notes'}` : null;
  if (complete || first?.ready) return { actions: [compare], line: line(waiting ?? 'Next: analyze curves') };
  if (!own) return { actions: [{ label: 'Try this piano', to: `${base}/record` }], line: TRY_LINE };
  const left = first?.left.length ?? 0;
  const toMark = left > 0 ? `Next: record ${left} ${recorded === 0 ? '' : 'more '}marked ${left === 1 ? 'key' : 'keys'}` : null;
  if (p === null || recorded === 0) return { actions: [{ label: 'Start recording', to: `${base}/record` }], line: toMark ?? 'Next: record your first note' };
  if (toMark) return { actions: [more], line: waiting ?? toMark };
  const missing = p.total - recorded;
  return {
    actions: [again ?? more],
    line: waiting ?? (again
      ? `Next: record ${p.doubtful} ${p.doubtful === 1 ? 'key' : 'keys'} again`
      : `Next: record ${missing} more ${missing === 1 ? 'note' : 'notes'}`),
  };
}

/** "No notes recorded yet", "85 recordings OK · 3 doubtful": each count when there is one; the first says what is counted. */
export function describeProgress(p: PianoProgress | null): string {
  if (p === null) return 'Progress unknown';
  if (p.recorded === 0) return 'No notes recorded yet';
  if (p.approximate) {
    return `${p.recorded} recorded`;
  }
  const counts: [number, string][] = [[p.passed, 'OK'], [p.doubtful, 'doubtful'], [p.notMeasured, 'not measured'], [p.analysing, 'analyzing']];
  return counts.filter(([n]) => n > 0)
    .map(([n, word], i) => `${n} ${i > 0 ? '' : n === 1 ? 'recording ' : 'recordings '}${word}`).join(' · ');
}

/** "today", "yesterday", "3 days ago", or a short date. */
export function describeActivity(iso: string | null | undefined, now: Date = new Date()): string | null {
  if (!iso) return null;
  const d = parseServerDate(iso);
  if (Number.isNaN(d.getTime())) return null;
  const startOf = (x: Date) => new Date(x.getFullYear(), x.getMonth(), x.getDate()).getTime();
  const days = Math.round((startOf(now) - startOf(d)) / 86_400_000);
  if (days <= 0) return 'today';
  if (days === 1) return 'yesterday';
  if (days < 7) return `${days} days ago`;
  return formatDate(iso);
}
