import React, { useCallback, useMemo } from 'react';
import type { Palette } from '../../shared/useCanvas';
import { formatB } from '../../shared/formatB';
import { midiToNoteName } from '../../utils/midi';
import type { NoteMap } from '../../types';
import { ChartMarks } from './ChartMarks';
import { fittedLine, type Dot } from './chartMath';
import type { StringBreak } from './compareData';
import { drawDots } from './drawDots';
import { drawStringBreak, stringBreakText, type Segment } from './drawStringBreak';
import PlotFrame, { type PlotGeometry } from './PlotFrame';

interface StiffnessChartProps {
  keyMin: number;
  keyMax: number;
  /** The measured B of each note. */
  dots: readonly Dot[];
  /** The fitted B at each key, from the fit that is drawn; empty without one. */
  fitted: NoteMap<number>;
  /** Where the strings probably change; null when not sure. */
  stringBreak: StringBreak | null;
  selectedMidi: number | null;
  onSelect: (midi: number) => void;
}

/** One scale for every piano, so that two can be compared by eye. Each grid line up is ten times as much. */
const RANGE = { min: 0.00005, max: 0.05 };
const GRID = [0.0001, 0.001, 0.01];

/** How stiff each string is: B per note on a log axis, and the pattern fitted to it. */
const StiffnessChart: React.FC<StiffnessChartProps> = ({ keyMin, keyMax, dots, fitted, stringBreak, selectedMidi, onSelect }) => {
  const shown = useMemo(() => dots.filter((d) => d.note >= keyMin && d.note <= keyMax), [dots, keyMin, keyMax]);
  const line = useMemo(() => fittedLine(fitted, new Set(shown.filter((d) => d.kind !== 'doubtful').map((d) => d.note))), [fitted, shown]);

  const draw = useCallback((ctx: CanvasRenderingContext2D, palette: Palette, at: PlotGeometry) => {
    const { margin, plotW, plotH, bottom, xOf } = at;
    const yOf = (B: number) => margin.top + (Math.log10(RANGE.max / B) / Math.log10(RANGE.max / RANGE.min)) * plotH;

    ctx.lineWidth = 1;
    ctx.setLineDash([1, 4]);
    ctx.strokeStyle = palette.grid;
    ctx.beginPath();
    for (const B of GRID) { ctx.moveTo(margin.left, Math.round(yOf(B)) + 0.5); ctx.lineTo(margin.left + plotW, Math.round(yOf(B)) + 0.5); }
    ctx.stroke();
    ctx.fillStyle = palette.inkSoft;
    ctx.textAlign = 'right';
    for (const B of GRID) ctx.fillText(String(B), margin.left - 6, yOf(B));

    const labelBreak = stringBreak && drawStringBreak(ctx, palette, at, stringBreak, selectedMidi);

    ctx.save();
    ctx.beginPath(); ctx.rect(margin.left, margin.top, plotW, plotH); ctx.clip();
    ctx.strokeStyle = palette.curve;
    ctx.lineWidth = 2;
    for (const s of line) {
      ctx.setLineDash(s.dotted ? [2, 3] : []);
      ctx.beginPath(); ctx.moveTo(xOf(s.from), yOf(fitted[s.from])); ctx.lineTo(xOf(s.to), yOf(fitted[s.to])); ctx.stroke();
    }
    ctx.restore();

    return () => {
      drawDots(ctx, palette, shown, { xOf, yOf, range: RANGE, top: margin.top, bottom, step: at.step, selectedMidi });
      labelBreak?.([
        ...line.map((s): Segment => [xOf(s.from), yOf(fitted[s.from]), xOf(s.to), yOf(fitted[s.to])]),
        ...shown.map((d): Segment => [xOf(d.note), yOf(d.value), xOf(d.note), yOf(d.value)]),
      ]);
    };
  }, [shown, fitted, line, stringBreak, selectedMidi]);

  const measured = (midi: number) => shown.find((d) => d.note === midi)?.value;
  const words = (B: number | undefined) => (B === undefined ? '–' : formatB(B));

  return (
    <PlotFrame
      keyMin={keyMin}
      keyMax={keyMax}
      left={54}
      selectedMidi={selectedMidi}
      onSelect={onSelect}
      draw={draw}
      caption="A higher dot is a stiffer string."
      about={(
        <>
          <p className="text-sm">The number B says how far the stiffness of a string pushes its partials (overtones) up. At each grid line, B is ten times as high as at the line below it.</p>
          {stringBreak && <p className="text-sm">{stringBreakText(stringBreak)}</p>}
          <ChartMarks set="stiffness" />
        </>
      )}
      label="Stiffness of each note. The arrow keys choose the note."
      valueText={selectedMidi === null ? 'No note' : `${midiToNoteName(selectedMidi)}, ${measured(selectedMidi) === undefined ? 'stiffness not measured' : `measured stiffness ${words(measured(selectedMidi))}`}`}
      tooltip={(midi) => (
        <>
          <b>{midiToNoteName(midi)}</b>
          {[['Measured', measured(midi)] as const, ['Stiffness line', fitted[midi]] as const].map(([name, B]) => (
            <div key={name} className="flex justify-between gap-3"><span>{name}</span><b>{words(B)}</b></div>
          ))}
        </>
      )}
      className="@max-[60rem]:portrait:h-99"
    />
  );
};

export default StiffnessChart;
