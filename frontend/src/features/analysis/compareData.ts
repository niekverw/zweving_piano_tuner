import type { AnalysisResult, NoteAccount, NoteMap, ProfileInfo, TuningRun } from '../../types';
import type { NoteState } from '../../components/noteState';
import { getMethod, methodShortName, methods, REFERENCE_ID } from '../../methods';
import { latestDoneRunsByAlgorithm, runProfile } from '../../methods/runs';
import { RAILSBACK_REFERENCE_DEVIATIONS } from '../../shared/railsbackReference';
import { resolveVisible } from './compareChoice';
import { seriesFromRun, type Dot, type Series } from './chartMath';
import { presetName } from '../../shared/profiles';
import type { Stretch } from '../../shared/useStretch';

export interface CompareDataInput {
  /** The current runs of the piano. */
  pool: readonly TuningRun[];
  stretch: Pick<Stretch, 'methodId' | 'presets' | 'all' | 'preferred' | 'defaultProfile' | 'runOf'>;
  /** The methods the person chose to draw for this piano, if they ever did. */
  stored: readonly string[] | undefined;
  /** Draw the other stretches of the fit beside the chosen one. */
  compareStretches: boolean;
}

interface CompareData {
  /** The finished run each method's curve is drawn from. Hidden methods have none. */
  drawn: Record<string, TuningRun>;
  /** Methods that can be drawn, and those that are. */
  availableIds: string[];
  visibleIds: string[];
  /** Display names that differ from the method's own: the fit is named with the stretch it was drawn with. */
  labels: Record<string, string>;
  /** The lines on the chart: the drawn methods, and the other stretches of the fit when asked for. */
  series: Series[];
  /** Every curve there is by method, drawn or not: its value can be read either way. */
  curves: Record<string, Series>;
}

/** What the Compare page shows, derived from the runs and the person's choices. */
export function compareData({ pool, stretch, stored, compareStretches }: CompareDataInput): CompareData {
  const { methodId: fitId, presets, all, preferred, defaultProfile } = stretch;
  const drawn: Record<string, TuningRun> = {};
  for (const run of latestDoneRunsByAlgorithm(pool, preferred, defaultProfile)) {
    if (getMethod(run.algorithm)?.offered !== false) drawn[run.algorithm] = run;
  }
  const availableIds = [...methods().map((m) => m.id).filter((id) => drawn[id]), REFERENCE_ID];
  const visibleIds = resolveVisible(stored, availableIds);

  const fitRun = fitId ? drawn[fitId] : undefined;
  const fitPreset = fitRun && all.find((p) => p.name === runProfile(fitRun, defaultProfile));
  const fitName = (p: ProfileInfo) => `${methodShortName(fitId!).short} · ${presetName(p)}`;
  const labels: Record<string, string> = fitId && fitPreset ? { [fitId]: fitName(fitPreset) } : {};

  const variants = compareStretches && fitId && fitRun && visibleIds.includes(fitId)
    ? presets.filter((p) => p !== fitPreset).flatMap((p) => {
      const run = stretch.runOf(pool, p.name);
      return run ? [{ ...seriesFromRun(run), variant: presetName(p) }] : [];
    })
    : [];
  const curves: Record<string, Series> = Object.fromEntries(availableIds.map((id) => [id, id === REFERENCE_ID ? { id, values: RAILSBACK_REFERENCE_DEVIATIONS } : seriesFromRun(drawn[id])]));
  return { drawn, availableIds, visibleIds, labels, series: [...visibleIds.map((id) => curves[id]), ...variants], curves };
}

/** The notes as recorded: their pitch in cents from equal temperament, as given (atPitch). A note without a pitch has no dot. */
export function recordedDots(results: NoteMap<AnalysisResult>, states: NoteMap<NoteState>): Dot[] {
  return Object.entries(results).flatMap(([key, r]) => {
    const note = Number(key);
    if (r.cents_deviation === null) return [];
    return [{ note, value: r.cents_deviation, kind: states[note] === 'doubtful' ? 'doubtful' as const : r.f0_estimated === true ? 'estimated' as const : 'measured' as const }];
  });
}

/** How far the piano as a whole stood from its pitch when it was recorded. */
export interface PianoOff {
  /** To 5 cents when `clear`, else to whole cents; below zero is low. */
  cents: number;
  /** The A4 it stood at, in whole Hz; null when that is the piano's own pitch. */
  hz: number | null;
  /** 10 cents or more off: said over the graph. Less is only said in its (i). */
  clear: boolean;
}

/** The value below which the share `p` of the sorted values lies, between two of them in proportion. */
export function quantile(sorted: readonly number[], p: number): number {
  const at = (sorted.length - 1) * p, lo = Math.floor(at);
  return sorted[lo] + (sorted[Math.min(lo + 1, sorted.length - 1)] - sorted[lo]) * (at - lo);
}

/**
 * The middle of recorded minus the curve Tune follows (`curve`), over the measured notes from C3 to C6: the bass and the
 * top stray further. Null unless there are 12 notes or more with the middle half of them within 15 cents, and they are
 * half a cent or more off. All limits, and the 10 cents of `clear`, are our choice.
 */
export function pianoOff(recorded: readonly Dot[], curve: Readonly<Record<number, number>>, a4 = 440): PianoOff | null {
  const off = recorded
    .filter((d) => d.kind === 'measured' && d.note >= 48 && d.note <= 84 && curve[d.note] !== undefined)
    .map((d) => d.value - curve[d.note])
    .sort((a, b) => a - b);
  if (off.length < 12 || quantile(off, 0.75) - quantile(off, 0.25) > 15) return null;
  const median = quantile(off, 0.5);
  if (Math.abs(median) < 0.5) return null;
  const clear = Math.abs(median) >= 10, hz = Math.round(a4 * 2 ** (median / 1200));
  return { cents: clear ? Math.round(median / 5) * 5 : Math.round(median), hz: hz === a4 ? null : hz, clear };
}

const offWords = ({ cents }: PianoOff): string =>
  `about ${Math.abs(cents)} ${Math.abs(cents) === 1 ? 'cent' : 'cents'} ${cents < 0 ? 'too low' : 'too high'}`;
const hzWords = ({ hz }: PianoOff): string => (hz === null ? '' : ` (A4 at about ${hz} Hz)`);

/** The sentence over the dots; from 25 cents low with what to do about it. Only your own piano (`mine`) has Edit piano. */
export const pianoOffText = (off: PianoOff, mine: boolean): string =>
  `This piano was ${offWords(off)}${hzWords(off)}.${
    off.cents <= -25 ? ` Raising it this far can break strings. Ask a piano tuner, or tune to a lower pitch${mine ? ' (Edit piano)' : ''}.` : ''}`;

/** The sentence in the (i), for a piano too little off to say it over the dots. */
export const pianoOffAboutText = (off: PianoOff): string =>
  `The piano as a whole was ${offWords(off)} when it was recorded${hzWords(off)}.`;

/** Two neighboring notes between which the stiffness jumps. */
export interface StringBreak { lo: number; hi: number }

/**
 * Where the B of the notes the fit used jumps so clearly that the strings probably change there; null when not sure.
 * The 4 notes up to a key are held against the 4 from the next one. The numbers were fixed before the rule was checked
 * on simulated pianos, where a line it draws is within one key of a real step in 98.8% of cases: change them only with a
 * new check.
 */
export function stringBreak(notes: NoteMap<Pick<NoteAccount, 'B'>>): StringBreak | null {
  const keys = Object.keys(notes).map(Number).filter((m) => m >= 24 && m <= 84 && (notes[m].B ?? 0) > 0).sort((a, b) => a - b);
  const B = keys.map((m) => notes[m].B as number);
  const jumps: (StringBreak & { size: number })[] = [];
  for (let i = 4; i + 4 <= keys.length; i++) {
    const lo = keys[i - 1], hi = keys[i];
    if (hi < 33 || hi > 72 || keys[i + 3] - keys[i - 4] > 12) continue;
    const below = B.slice(i - 4, i), above = B.slice(i, i + 4);
    // How far apart the two groups are, up or down; 1 when they overlap.
    const size = Math.log(Math.max(Math.min(...above) / Math.max(...below), Math.min(...below) / Math.max(...above), 1));
    jumps.push({ lo, hi, size });
  }
  const best = jumps.reduce<(typeof jumps)[number] | null>((a, b) => (a === null || b.size >= a.size ? b : a), null);
  if (!best || best.size < Math.log(1.8) || best.hi - best.lo > 2) return null;
  // With a second jump elsewhere there is no telling which one it is.
  if (jumps.some((j) => Math.abs(j.hi - best.hi) >= 3 && j.size > best.size / 2)) return null;
  return { lo: best.lo, hi: best.hi };
}

/** What the stiffness graph shows: the measured B of each note, the line of the fit that is drawn, and where it jumps. An assumed B is not stored, and never a dot. */
export function stiffnessData(results: NoteMap<AnalysisResult>, states: NoteMap<NoteState>, fit: TuningRun | undefined): { dots: Dot[]; fitted: NoteMap<number>; stringBreak: StringBreak | null } {
  const notes = fit?.notes ?? {};
  const dots = Object.entries(results).flatMap(([key, r]) => {
    const note = Number(key);
    if (r.B === null) return [];
    return [{ note, value: r.B, kind: states[note] === 'doubtful' ? 'doubtful' as const : 'measured' as const, anomaly: notes[note]?.b_anomaly === true }];
  });
  const fitted: NoteMap<number> = {};
  for (const [key, account] of Object.entries(notes)) if (account.model_B !== null) fitted[Number(key)] = account.model_B;
  return { dots, fitted, stringBreak: stringBreak(notes) };
}
