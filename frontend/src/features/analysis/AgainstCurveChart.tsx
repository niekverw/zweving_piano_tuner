import React, { useCallback, useMemo } from 'react';
import type { Palette } from '../../shared/useCanvas';
import { usePhone } from '../../shared/usePhone';
import { alpha } from '../../theme';
import type { NoteMap } from '../../types';
import { midiToNoteName } from '../../utils/midi';
import { ChartMarks } from './ChartMarks';
import { outside, type Dot } from './chartMath';
import { fmtCents } from './fmtCents';
import { leftOf } from './InTuneChart';
import PlotFrame, { type PlotGeometry } from './PlotFrame';

const RANGE = { min: -15, max: 15 };
const GRID = [-10, 10];

interface AgainstCurveChartProps {
  keyMin: number;
  keyMax: number;
  /** Cents from the curve, without what the whole piano is off. */
  dots: readonly Dot[];
  /** What the whole piano is off, in cents. */
  offset: number;
  /** Cents between two strings, where they differ. */
  apart: NoteMap<number>;
  curveName: string;
  selectedMidi: number | null;
  onSelect: (midi: number) => void;
}

/** What the bars above are made from: every recorded note against the curve. */
const AgainstCurveChart: React.FC<AgainstCurveChartProps> = ({ keyMin, keyMax, dots, offset, apart, curveName, selectedMidi, onSelect }) => {
  const phone = usePhone();
  // The uncertain ones first, so that they never cover a measured one.
  const shown = useMemo(() => dots.filter((d) => d.note >= keyMin && d.note <= keyMax).sort((a, b) => Number(a.kind === 'measured') - Number(b.kind === 'measured')), [dots, keyMin, keyMax]);

  const draw = useCallback((ctx: CanvasRenderingContext2D, palette: Palette, at: PlotGeometry) => {
    const { margin, plotW, bottom, xOf, step } = at;
    const top = margin.top + at.captionHeight;
    const yOf = (cents: number) => top + ((RANGE.max - cents) / (RANGE.max - RANGE.min)) * (bottom - top);
    const line = (cents: number) => { const y = Math.round(yOf(cents)) + 0.5; ctx.beginPath(); ctx.moveTo(margin.left, y); ctx.lineTo(margin.left + plotW, y); ctx.stroke(); };
    ctx.lineWidth = 1;
    ctx.strokeStyle = palette.grid;
    ctx.setLineDash([1, 4]);
    GRID.forEach(line);
    ctx.setLineDash([]);
    line(0);
    ctx.fillStyle = palette.inkSoft;
    ctx.textAlign = 'right';
    for (const cents of [-10, 0, 10]) ctx.fillText(fmtCents(cents, 0), margin.left - 6, yOf(cents));

    return () => {
      const r = Math.min(2.5, 0.35 * step + 0.6);
      const quiet = alpha(palette.curve, 0.6);
      for (const d of shown) {
        const measured = d.kind === 'measured', chosen = d.note === selectedMidi;
        const x = xOf(d.note), side = outside(d.value, RANGE), gap = apart[d.note];
        ctx.fillStyle = chosen ? palette.ink : measured ? palette.inkSoft : palette.page;
        ctx.strokeStyle = quiet;
        ctx.beginPath();
        if (side) {
          const y = side === 'up' ? top : bottom, h = side === 'up' ? 6 : -6;
          ctx.moveTo(x, y); ctx.lineTo(x - r - 0.5, y + h); ctx.lineTo(x + r + 0.5, y + h); ctx.closePath();
        } else {
          const size = (measured ? r : r * 0.8) + (chosen ? 1.5 : 0);
          const half = gap === undefined ? size : Math.max(size + 2, ((bottom - top) * gap) / (RANGE.max - RANGE.min) / 2);
          // A tall dot stays inside the chart.
          const from = gap === undefined ? yOf(d.value) - half : Math.max(yOf(d.value) - half, top), to = gap === undefined ? yOf(d.value) + half : Math.min(yOf(d.value) + half, bottom);
          ctx.roundRect(x - size, from, 2 * size, to - from, size);
        }
        ctx.fill();
        if (!measured && !chosen) ctx.stroke();
      }
    };
  }, [shown, apart, selectedMidi]);

  const whole = Math.round(Math.abs(offset));
  const say = (midi: number) => {
    const d = shown.find((s) => s.note === midi);
    if (!d) return 'No pitch';
    return `${fmtCents(d.value)} ¢ from the curve${d.kind === 'measured' ? '' : `, ${d.kind}`}`;
  };

  return (
    <PlotFrame
      keyMin={keyMin}
      keyMax={keyMax}
      left={leftOf(phone)}
      selectedMidi={selectedMidi}
      onSelect={onSelect}
      draw={draw}
      caption="Cents from the curve"
      about={(
        <>
          <p className="text-sm">Each dot is a recorded note, compared with this curve: {curveName}.{whole > 0 && ` The piano as a whole is about ${whole} ${whole === 1 ? 'cent' : 'cents'} ${offset < 0 ? 'too low' : 'too high'}, but the dots don’t show that.`}</p>
          <p className="text-sm">If the dots slowly rise or fall over many keys, you see that only here. The bars above compare each note only with its octaves, fifths and fourths.</p>
          <ChartMarks set="against" />
        </>
      )}
      label="Each recorded note against the curve. The arrow keys choose the note."
      valueText={selectedMidi === null ? 'No note' : `${midiToNoteName(selectedMidi)}, ${say(selectedMidi)}`}
      tooltip={(midi) => <><b>{midiToNoteName(midi)}</b><div>{say(midi)}</div></>}
      className="h-44! @min-[60rem]:flex-none! @min-[60rem]:mt-0!"
    />
  );
};

export default AgainstCurveChart;
