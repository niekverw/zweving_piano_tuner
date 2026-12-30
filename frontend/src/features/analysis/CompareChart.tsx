import React, { useCallback, useMemo, useState } from 'react';
import type { Palette } from '../../shared/useCanvas';
import { getMethod, markerLines, methodShortName, type MarkerShape } from '../../methods';
import { ChartMarks } from './ChartMarks';
import type { StringBreak } from './compareData';
import { drawDots } from './drawDots';
import { drawStringBreak, stringBreakText, type Segment } from './drawStringBreak';
import { fmtCents as fmt } from './fmtCents';
import PlotFrame, { type PlotGeometry, type Point } from './PlotFrame';
import { midiToNoteName } from '../../utils/midi';
import { pitchWords } from '../../shared/pianoPitch';
import { NOTE_STATE_LABEL, type NoteState } from '../../components/noteState';
import type { NoteMap } from '../../types';
import {
  clipMarks, curveAt, drawPlan, farthestOutside, fitRange, isolatedNotes, outlierIds, fitValues, gridValues, trimmedValues, KIND_DASH, variantDash, type Dot, type Series,
} from './chartMath';

interface CompareChartProps {
  keyMin: number;
  keyMax: number;
  series: Series[];
  /** The curve Tune follows: in ink, the others grey. */
  followed: string | null;
  /** The curve brought forward (pointed at, focused or selected): drawn last, in ink and wider. */
  forward: string | null;
  onPoint: (id: string | null) => void;
  /** Selects a curve, or clears it when it is the selected one (or null). */
  onPick: (id: string | null) => void;
  /** The recording check of each note, said while pointing at it. */
  states: NoteMap<NoteState>;
  selectedMidi: number | null;
  onSelect: (midi: number) => void;
  /** Display names that differ from the method's own. */
  labels?: Record<string, string>;
  /** A run is in flight: the value axis may grow but not shrink, so the lines do not jump while waiting. */
  holdRange?: boolean;
  /** Fit the axis to the methods that are not outliers. */
  close?: boolean;
  /** The pitch of each note as recorded, drawn over the lines; null while that is off. */
  recorded?: readonly Dot[] | null;
  /** The pitch of the piano (A4, Hz), said in the caption when it is not 440. */
  a4?: number;
  /** What is said of the piano as a whole, shown with the dots. */
  pianoNote?: string | null;
  /** The same for a piano only a little off, shown in the (i) with the dots. */
  pianoAbout?: string | null;
  /** Where the strings probably change; null when not sure, or while no line of the fit is drawn. */
  stringBreak?: StringBreak | null;
}

/** Kept free above the scale while dots are on, so that the caption covers none; more when the caption wraps. */
const CAPTION_ROOM = 28;
function drawMarker(ctx: CanvasRenderingContext2D, palette: Palette, shape: MarkerShape, filled: boolean, x: number, y: number, color: string) {
  if (shape === 'none') return;
  const lines = markerLines(shape, 3.5);
  ctx.fillStyle = filled ? color : palette.page;
  ctx.strokeStyle = color;
  ctx.lineWidth = 1.5;
  ctx.setLineDash([]);
  ctx.beginPath();
  if (lines === null) ctx.arc(x, y, 3.5, 0, Math.PI * 2);
  else {
    for (const line of lines) {
      line.forEach(([dx, dy], i) => (i === 0 ? ctx.moveTo(x + dx, y + dy) : ctx.lineTo(x + dx, y + dy)));
      if (shape !== 'plus') ctx.closePath();
    }
  }
  if (shape !== 'plus') ctx.fill();
  ctx.stroke();
}

const nameOf = (s: Series, labels: Record<string, string>): string => s.variant ?? labels[s.id] ?? methodShortName(s.id).short;

/** Each curve's stretch from equal temperament, in cents, per note; a curve is picked by its line or its chip. */
const CompareChart: React.FC<CompareChartProps> = ({ keyMin, keyMax, series, followed, forward, onPoint, onPick, states, selectedMidi, onSelect, labels = {}, holdRange = false, close = false, recorded = null, a4 = 440, pianoNote = null, pianoAbout = null, stringBreak = null }) => {
  const outliers = useMemo(() => outlierIds(series), [series]);
  const fitted = useMemo(() => fitRange([...fitValues(close ? series.filter((s) => !outliers.includes(s.id)) : series), ...trimmedValues(recorded ?? [])]), [series, close, outliers, recorded]);
  const [range, setRange] = useState(fitted);
  const wanted = holdRange ? { min: Math.min(range.min, fitted.min), max: Math.max(range.max, fitted.max) } : fitted;
  if (wanted.min !== range.min || wanted.max !== range.max) setRange(wanted);
  const grid = useMemo(() => gridValues(range), [range]);

  const scaleTop = useCallback((at: PlotGeometry) => at.margin.top + (recorded ? Math.max(CAPTION_ROOM, at.captionHeight + 4) : 0), [recorded]);
  const scale = useCallback((at: PlotGeometry) => {
    const top = scaleTop(at);
    return (c: number) => top + ((range.max - c) / (range.max - range.min)) * (at.bottom - top);
  }, [scaleTop, range]);

  const draw = useCallback((ctx: CanvasRenderingContext2D, palette: Palette, at: PlotGeometry) => {
    const { margin, plotW, bottom, xOf } = at;
    const top = scaleTop(at);
    const yOf = scale(at);

    // Grid: dotted at the round values. Equal temperament is the solid zero line.
    ctx.lineWidth = 1;
    ctx.setLineDash([1, 4]);
    ctx.strokeStyle = palette.grid;
    ctx.beginPath();
    for (const c of grid) { if (c === 0) continue; ctx.moveTo(margin.left, Math.round(yOf(c)) + 0.5); ctx.lineTo(margin.left + plotW, Math.round(yOf(c)) + 0.5); }
    ctx.stroke();
    ctx.setLineDash([]);
    ctx.fillStyle = palette.inkSoft;
    ctx.textAlign = 'right';
    for (const c of grid) ctx.fillText(c === 0 ? 'ET' : fmt(c, 0), margin.left - 6, yOf(c));
    ctx.strokeStyle = palette.inkSoft;
    ctx.beginPath(); ctx.moveTo(margin.left, Math.round(yOf(0)) + 0.5); ctx.lineTo(margin.left + plotW, Math.round(yOf(0)) + 0.5); ctx.stroke();

    const labelBreak = stringBreak && drawStringBreak(ctx, palette, at, stringBreak, selectedMidi, top);
    // What the label of that line must keep clear of: the ET line, the curves and, below, whatever is drawn over them.
    const taken: Segment[] = [[margin.left, yOf(0), margin.left + plotW, yOf(0)]];

    // Method lines and sparse markers. Used notes: solid line, filled marker. Filled-in and extended notes:
    // dashed piece, hollow marker. Notes without a value: a gap. At the limit: a small tick above the point.
    const rank = (s: Series) => (s.variant !== undefined ? 0 : s.id === forward ? 3 : s.id === followed ? 2 : 1);
    for (const s of [...series].sort((a, b) => rank(a) - rank(b))) {
      const method = getMethod(s.id);
      const light = s.variant !== undefined;
      // Ink for the curve Tune follows and the one brought forward, grey for the others: told apart by width, dash and
      // marker, so nothing has to fade. The stretch companions are thin grey.
      const isForward = !light && s.id === forward;
      const color = !light && (isForward || s.id === followed) ? palette.ink : palette.curve;
      const plan = drawPlan(s);
      if (plan.points.length === 0) continue;
      const dash = method && method.dash !== 'none' ? method.dash.split(' ').map((n) => Number(n) * 1.2) : [];
      taken.push(
        ...plan.segments.map((g): Segment => [xOf(g.from), yOf(s.values[g.from]), xOf(g.to), yOf(s.values[g.to])]),
        ...plan.points.map((p): Segment => [xOf(p.note), yOf(p.cents), xOf(p.note), yOf(p.cents)]),
      );
      ctx.strokeStyle = color;
      ctx.lineWidth = light ? 1 : (method?.width ?? 1.5) + (isForward ? 1 : 0);
      ctx.save();
      ctx.beginPath(); ctx.rect(margin.left, top, plotW, bottom - top); ctx.clip();
      for (const seg of plan.segments) {
        ctx.setLineDash(light ? variantDash(s, series).split(' ').map(Number) : seg.kind in KIND_DASH ? [...KIND_DASH[seg.kind as keyof typeof KIND_DASH]] : dash);
        ctx.beginPath();
        ctx.moveTo(xOf(seg.from), yOf(s.values[seg.from]));
        ctx.lineTo(xOf(seg.to), yOf(s.values[seg.to]));
        ctx.stroke();
      }
      ctx.setLineDash([]);
      // Every sixth note is marked; a note with no line on either side always is, or it would not be seen.
      const lone = isolatedNotes(plan);
      const withMarks = !light && method?.reference !== true;
      plan.points.forEach((p, i) => {
        const x = xOf(p.note), y = yOf(p.cents);
        if ((!withMarks && !lone.has(p.note)) || p.cents > range.max || p.cents < range.min) return;
        if (lone.has(p.note) || i % 6 === 0 || i === plan.points.length - 1) drawMarker(ctx, palette, method?.marker ?? 'circle', p.derived ? false : (method?.markerFilled ?? true), x, y, color);
        else if (p.derived && i % 3 === 0) drawMarker(ctx, palette, 'circle', false, x, y, color);
        if (!withMarks) return;
        if (p.anomaly) { ctx.strokeStyle = color; ctx.lineWidth = 1.25; ctx.setLineDash([]); ctx.beginPath(); ctx.arc(x, y, 7, 0, Math.PI * 2); ctx.stroke(); }
        if (p.atLimit) { ctx.strokeStyle = color; ctx.lineWidth = 1.25; ctx.beginPath(); ctx.moveTo(x, y - 9); ctx.lineTo(x, y - 5); ctx.stroke(); }
      });
      ctx.restore();
      // Where a line leaves the plot: a small arrow at the edge, in the line's colour.
      ctx.fillStyle = color;
      ctx.setLineDash([]);
      for (const mk of clipMarks(plan.points, range)) {
        const x = xOf(mk.note);
        const y = mk.dir === 'up' ? top + 1 : bottom - 1;
        const d = mk.dir === 'up' ? 1 : -1;
        ctx.beginPath(); ctx.moveTo(x, y); ctx.lineTo(x - 4, y + 7 * d); ctx.lineTo(x + 4, y + 7 * d); ctx.closePath(); ctx.fill();
      }
    }

    return () => {
      // A ring on the followed curve at the selected note, and over the lines the notes as recorded.
      const value = selectedMidi === null ? undefined : series.find((s) => s.id === followed && s.variant === undefined)?.values[selectedMidi];
      if (selectedMidi !== null && value !== undefined && value <= range.max && value >= range.min) {
        ctx.strokeStyle = palette.ink;
        ctx.lineWidth = 2.5;
        ctx.beginPath(); ctx.arc(Math.round(xOf(selectedMidi)) + 0.5, yOf(value), 8, 0, Math.PI * 2); ctx.stroke();
      }
      if (recorded) {
        const shown = recorded.filter((d) => d.note >= keyMin && d.note <= keyMax);
        drawDots(ctx, palette, shown, { xOf, yOf, range, top, bottom, step: at.step, selectedMidi });
        taken.push(...shown.map((d): Segment => [xOf(d.note), yOf(d.value), xOf(d.note), yOf(d.value)]));
      }
      // Close view (drawn last, over the cursor line): each outlier that leaves the plot is named at the frame it leaves by, with its extreme value.
      if (close) {
        const stacked = { top: 0, bottom: 0 };
        for (const s of series) {
          if (!outliers.includes(s.id) || s.variant !== undefined) continue;
          const worst = farthestOutside(s, range);
          if (!worst) continue;
          const up = worst.cents > range.max;
          const text = `${methodShortName(s.id).short} ${fmt(worst.cents, 0)} at ${midiToNoteName(worst.note)}`;
          const tw = ctx.measureText(text).width;
          const x = Math.max(margin.left, Math.min(xOf(worst.note) + 8, margin.left + plotW - tw));
          const y = up ? top + 12 + 15 * stacked.top++ : bottom - 10 - 15 * stacked.bottom++;
          ctx.fillStyle = palette.page;
          ctx.fillRect(x - 2, y - 7, tw + 4, 14);
          ctx.fillStyle = s.id === followed ? palette.ink : palette.inkSoft;
          ctx.textAlign = 'left';
          ctx.fillText(text, x, y);
          taken.push([x, y - 5, x + tw, y - 5], [x, y + 5, x + tw, y + 5]);
        }
      }
      labelBreak?.(taken);
    };
  }, [series, range, grid, keyMin, keyMax, selectedMidi, followed, forward, close, outliers, recorded, stringBreak, scaleTop, scale]);

  const curveUnder = (point: Point, at: PlotGeometry) => curveAt(series, point, at.xOf, scale(at));
  const pitch = pitchWords(a4);
  const dotAt = (midi: number) => recorded?.find((d) => d.note === midi)?.value;

  return (
    <PlotFrame
      keyMin={keyMin}
      keyMax={keyMax}
      left={44}
      selectedMidi={selectedMidi}
      onSelect={onSelect}
      draw={draw}
      caption={pitch ? `Cents from ET, ${pitch}` : 'Cents from equal temperament'}
      note={recorded ? pianoNote : null}
      about={(
        <>
          {recorded && (
            <>
              <p className="text-sm">The dots are your recordings, and the line is what to tune to. The dots only move when you record again.</p>
              {pianoAbout && <p className="text-sm">{pianoAbout}</p>}
              <ChartMarks set="recorded" />
            </>
          )}
          <p className="text-sm">Each line is one method’s curve, which shows how high to tune each note. ET is equal temperament, the plain scale without stretch. Above the ET line you tune higher than that scale.</p>
          <ChartMarks set="curves" />
          {stringBreak && <p className="text-sm">{stringBreakText(stringBreak)}</p>}
        </>
      )}
      label="Cents from equal temperament of each curve, per note. The arrow keys choose the note."
      valueText={selectedMidi === null ? 'No note' : `${midiToNoteName(selectedMidi)}${dotAt(selectedMidi) === undefined ? '' : `, as recorded ${fmt(dotAt(selectedMidi))} cents`}`}
      tooltip={(midi) => (series.length > 0 || recorded) && (
        <>
          <b>{midiToNoteName(midi)}</b>{states[midi] && ` ${NOTE_STATE_LABEL[states[midi]]}`}
          {[...(recorded ? [{ key: 'recorded', name: 'As recorded', cents: dotAt(midi) }] : []), ...series.map((s) => ({ key: `${s.id}-${s.variant ?? ''}`, name: nameOf(s, labels), cents: s.values[midi] }))].map((row) => (
            <div key={row.key} className="flex justify-between gap-3">
              <span className="truncate">{row.name}</span>
              <b className="shrink-0">{fmt(row.cents)}{row.cents !== undefined && ' ¢'}</b>
            </div>
          ))}
        </>
      )}
      onPress={(point, at) => { const curve = curveUnder(point, at); if (curve !== null) onPick(curve); }}
      onHover={(point, at) => onPoint(point && curveUnder(point, at))}
    >
      {series.length === 0 && !recorded && (
        <p className="pointer-events-none absolute inset-x-0 top-1/3 text-center text-sm text-ink-soft">No curves shown</p>
      )}
    </PlotFrame>
  );
};

export default CompareChart;
