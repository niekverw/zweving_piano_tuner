import type { NoteAccount, NoteMap, TuningRun } from '../../types';
import { runNotes, isDerived, effectiveStatus, hasNoValue, type ShownStatus } from '../../shared/runNotes';

export interface Series {
  id: string;
  /** Deviation from equal temperament in cents, per note. */
  values: NoteMap<number>;
  /** Per-note status of the run (absent for runs from before the status was recorded). */
  notes?: NoteMap<NoteAccount>;
  /** Another stretch of the same method, drawn thin and light and named with this text at the line's end. */
  variant?: string;
}

/** Per-note deviations of a finished run. */
export function seriesFromRun(run: TuningRun): Series {
  const values: NoteMap<number> = {};
  for (const [note, cents] of Object.entries(run.deviations_json ?? {})) {
    if (typeof cents === 'number' && Number.isFinite(cents)) values[Number(note)] = cents;
  }
  const notes = runNotes(run);
  return notes ? { id: run.algorithm, values, notes } : { id: run.algorithm, values };
}

/** A point to draw: the note, its value and whether it is a measurement. */
interface DrawPoint { note: number; cents: number; derived: boolean; kind: ShownStatus; atLimit: boolean; anomaly?: boolean }
/** A line piece between two neighbouring drawn notes. Dashed when either end is not a measurement. */
interface DrawSegment { from: number; to: number; dashed: boolean; kind: ShownStatus }

/**
 * What to draw for one series. Notes without a value (left out, or not reached by the method) give no point, and no
 * line across them (a gap).
 * Filled and extrapolated notes are drawn, but hollow and dashed, because they are not measurements.
 */
export function drawPlan(series: Series): { points: DrawPoint[]; segments: DrawSegment[]; gaps: number[] } {
  const notes = series.notes ?? {};
  const points: DrawPoint[] = [];
  const gaps: number[] = [];
  for (const key of Object.keys(series.values).map(Number).sort((a, b) => a - b)) {
    const info = notes[key];
    // A gap only where there is truly no value: nothing to show.
    if (info && hasNoValue(info, series.id)) { gaps.push(key); continue; }
    points.push({ note: key, cents: series.values[key], derived: isDerived(info, series.id), kind: info ? effectiveStatus(info, series.id) : 'used', atLimit: info?.at_limit === true, anomaly: info?.b_anomaly === true });
  }
  for (const [m, info] of Object.entries(notes)) if (hasNoValue(info, series.id) && !gaps.includes(Number(m))) gaps.push(Number(m));
  const rank: Record<ShownStatus, number> = { used: 0, excluded: 0, filled: 1, stored_b: 1, model_only: 2, extrapolated: 3, not_measured: 0 };
  const segments: DrawSegment[] = [];
  for (let i = 1; i < points.length; i++) {
    const a = points[i - 1], b = points[i];
    if (gaps.some((m) => m > a.note && m < b.note)) continue;
    const kind = rank[a.kind] >= rank[b.kind] ? a.kind : b.kind;
    segments.push({ from: a.note, to: b.note, dashed: a.derived || b.derived, kind });
  }
  return { points, segments, gaps };
}

export interface ValueRange { min: number; max: number }

/** The cents range that fits all values: zero always inside, rounded outward to 5 cents, at least 10 wide. */
export function fitRange(all: number[]): ValueRange {
  const lo = Math.min(0, ...all);
  const hi = Math.max(0, ...all);
  let min = Math.floor(lo / 5) * 5;
  let max = Math.ceil(hi / 5) * 5;
  if (min === 0 && max === 0) return { min: -5, max: 5 };
  if (max - min < 10) { if (min === 0) max = min + 10; else if (max === 0) min = max - 10; else { min -= 5; max += 5; } }
  return { min: min + 0, max: max + 0 };
}

/** Gridline values inside the range: about three to eight of them, depending on the span; zero is always one. */
export function gridValues(range: ValueRange): number[] {
  const span = range.max - range.min;
  const step = span <= 30 ? 5 : span <= 60 ? 10 : span <= 160 ? 20 : span <= 400 ? 50 : 100;
  const out: number[] = [];
  for (let c = Math.ceil(range.min / step) * step; c <= range.max; c += step) out.push(c);
  return out;
}

/**
 * The values the y-range is fitted to: every value that is drawn, including extended points and an
 * overlaid older run, so nothing is ever cut off. Notes without a value never count.
 */
export function fitValues(series: Series[]): number[] {
  const out: number[] = [];
  for (const s of series) {
    for (const [key, v] of Object.entries(s.values)) {
      const info = s.notes?.[Number(key)];
      if (info && hasNoValue(info, s.id)) continue;
      out.push(v);
    }
  }
  return out;
}

/** The dashes of the pieces of a line that were not measured, by what the note is shown as. */
export const KIND_DASH = { filled: [6, 3], stored_b: [10, 3], model_only: [2, 3], extrapolated: [1, 5] } as const;

/** The other stretches of a method, drawn with it: thin, each with its own dash. */
const VARIANT_DASH = ['2 4', '8 4'];
export const variantDash = (s: Series, series: readonly Series[]) => VARIANT_DASH[series.filter((v) => v.variant !== undefined).indexOf(s) % VARIANT_DASH.length];

/** One note's own value, drawn as a mark: its pitch as recorded, or its measured B. */
export interface Dot {
  note: number;
  value: number;
  kind: 'measured' | 'estimated' | 'doubtful';
  /** Far from the fitted line. */
  anomaly?: boolean;
}

/** What the axis takes in of the dots: those of passed notes, without the lowest and highest 5%, so that a wrong key does not stretch it. */
export function trimmedValues(dots: readonly Dot[]): number[] {
  const passed = dots.filter((d) => d.kind !== 'doubtful').map((d) => d.value).sort((a, b) => a - b);
  const cut = Math.floor(passed.length * 0.05);
  return passed.slice(cut, passed.length - cut);
}

export const dotRadius = (keyStep: number): number => Math.min(3.2, 0.42 * keyStep + 0.6);

/** The edge a value is beyond; null when it is inside. */
export const outside = (value: number, range: ValueRange): 'up' | 'down' | null => (value > range.max ? 'up' : value < range.min ? 'down' : null);

/** The fitted line of B: a piece between neighbouring keys, dotted where either end has no B of its own or a key between is missing. */
export function fittedLine(values: NoteMap<number>, own: ReadonlySet<number>): { from: number; to: number; dotted: boolean }[] {
  const keys = Object.keys(values).map(Number).sort((a, b) => a - b);
  return keys.slice(1).map((to, i) => ({ from: keys[i], to, dotted: to - keys[i] > 1 || !own.has(keys[i]) || !own.has(to) }));
}

/** Where a line leaves the plot: the (fractional) note at the edge and which edge. */
interface ClipMark { note: number; dir: 'up' | 'down' }

/**
 * Walks the drawn points and returns one mark for each place the line goes beyond the range
 * (so it is clipped at the plot edge), at the note where it crosses the edge.
 */
export function clipMarks(points: DrawPoint[], range: ValueRange): ClipMark[] {
  const marks: ClipMark[] = [];
  let prevSide: 'up' | 'down' | null = null;
  for (let i = 0; i < points.length; i++) {
    const cur = outside(points[i].cents, range);
    if (cur !== null && cur !== prevSide) {
      const edge = cur === 'up' ? range.max : range.min;
      if (i === 0) marks.push({ note: points[i].note, dir: cur });
      else {
        const a = points[i - 1], b = points[i];
        const t = (edge - a.cents) / (b.cents - a.cents);
        marks.push({ note: a.note + t * (b.note - a.note), dir: cur });
      }
    }
    prevSide = cur;
  }
  return marks;
}

/** Drawn notes with no line piece on either side (both neighbours left out): only a marker can show them. */
export function isolatedNotes(plan: Pick<ReturnType<typeof drawPlan>, 'points' | 'segments'>): Set<number> {
  const joined = new Set(plan.segments.flatMap((s) => [s.from, s.to]));
  return new Set(plan.points.map((p) => p.note).filter((n) => !joined.has(n)));
}

/** A drawn method is an outlier when its span is more than this many times the median span of the drawn methods. */
export const OUTLIER_SPAN_RATIO = 2;

/** Highest minus lowest drawn value. */
function span(series: Series): number {
  const v = fitValues([series]);
  return v.length > 0 ? Math.max(...v) - Math.min(...v) : 0;
}

/** The methods that flatten the others on a shared axis. Stretch companions are not methods of their own. */
export function outlierIds(series: Series[]): string[] {
  const methods = series.filter((s) => s.variant === undefined);
  const spans = methods.map(span).sort((a, b) => a - b);
  const mid = Math.floor(spans.length / 2);
  const median = spans.length % 2 === 1 ? spans[mid] : (spans[mid - 1] + spans[mid]) / 2;
  return methods.filter((s) => span(s) > OUTLIER_SPAN_RATIO * median).map((s) => s.id);
}

/** The drawn value of a series that lies farthest outside the range; null when all of it is inside. */
export function farthestOutside(series: Series, range: ValueRange): { note: number; cents: number } | null {
  let worst: { note: number; cents: number } | null = null;
  let by = 0;
  for (const p of drawPlan(series).points) {
    const d = Math.max(p.cents - range.max, range.min - p.cents);
    if (d > by) { by = d; worst = { note: p.note, cents: p.cents }; }
  }
  return worst;
}

/**
 * The curve under a point of the plot: the id of the nearest line within `within` px, or null. Stretch companions are
 * not curves of their own.
 */
export function curveAt(series: readonly Series[], at: { x: number; y: number }, xOf: (note: number) => number, yOf: (cents: number) => number, within = 8): string | null {
  let best: string | null = null;
  let distance = within;
  for (const s of series) {
    if (s.variant !== undefined) continue;
    for (const seg of drawPlan(s).segments) {
      const x1 = xOf(seg.from), x2 = xOf(seg.to), y1 = yOf(s.values[seg.from]), y2 = yOf(s.values[seg.to]);
      const t = Math.max(0, Math.min(1, ((at.x - x1) * (x2 - x1) + (at.y - y1) * (y2 - y1)) / ((x2 - x1) ** 2 + (y2 - y1) ** 2 || 1)));
      const d = Math.hypot(at.x - x1 - t * (x2 - x1), at.y - y1 - t * (y2 - y1));
      if (d < distance) { distance = d; best = s.id; }
    }
  }
  return best;
}
