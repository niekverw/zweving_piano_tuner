import React, { useCallback, useMemo } from 'react';
import type { Palette } from '../../shared/useCanvas';
import { usePhone } from '../../shared/usePhone';
import { alpha } from '../../theme';
import { midiToNoteName } from '../../utils/midi';
import { drawDots } from './drawDots';
import { leftOf } from './InTuneChart';
import { differsWords, FULL, QUIET, SHOWN, strength, type NoteDifferences, type NoteOvertones } from './overtones';
import PlotFrame, { type PlotGeometry } from './PlotFrame';

/** The weakest still has a shade: it was measured. */
const FAINTEST = 0.1;

const plotTop = (at: PlotGeometry) => at.margin.top + Math.max(34, at.captionHeight + 8);
const rowOf = (at: PlotGeometry) => (at.bottom - plotTop(at)) / SHOWN;
/** The middle of the row of an overtone; number 1 is the lowest. */
const yOf = (number: number, at: PlotGeometry) => at.bottom - (number - 0.5) * rowOf(at);

const tagY = (_: number, at: PlotGeometry) => ({ tag: at.margin.top, point: plotTop(at) - 4 });

interface OvertonesChartProps {
  keyMin: number;
  keyMax: number;
  notes: readonly NoteOvertones[];
  /** Each key against the ones around it, drawn in the place of the strength; null while that is off. */
  differences: readonly NoteDifferences[] | null;
  selectedMidi: number | null;
  onSelect: (midi: number) => void;
}

/** A bar of the legend, on its line as in the graph. */
const Sample: React.FC<{ up: boolean }> = ({ up }) => (
  <svg width="12" height="20" viewBox="0 0 12 20" className="mr-1 inline-block align-middle forced-color-adjust-none">
    <path d="M0 10h12" stroke="var(--color-line)" />
    <rect x="3" y={up ? 1 : 10} width="6" height="9" fill={up ? 'var(--color-ink)' : 'var(--color-curve)'} />
  </svg>
);

/**
 * The tone of each key: a column per note, a row per overtone, and the shade says how strong it is. Against the
 * neighbors each row has a line instead, with a bar up for clearly stronger and down for clearly weaker.
 */
const OvertonesChart: React.FC<OvertonesChartProps> = ({ keyMin, keyMax, notes, differences, selectedMidi, onSelect }) => {
  const phone = usePhone();
  const left = leftOf(phone);
  const byNote = useMemo(() => {
    const other = new Map(differences?.map((n) => [n.note, n]));
    return new Map(notes.filter((n) => n.note >= keyMin && n.note <= keyMax).map((n) => [n.note, { ...n, differences: [], standsOut: false, ...other.get(n.note), drawn: other.get(n.note)?.differences ?? n.levels }]));
  }, [notes, differences, keyMin, keyMax]);
  const comparing = differences !== null;

  const draw = useCallback((ctx: CanvasRenderingContext2D, palette: Palette, at: PlotGeometry) => {
    const { margin, bottom, xOf, step } = at;
    const top = plotTop(at), row = rowOf(at);
    // The outer keys stay clear of the numbers and the edge.
    const width = Math.min(step, 2 * Math.min(margin.right, left - 20));
    // On whole pixels of the screen, so that neighbors touch without a seam.
    const px = ctx.getTransform().a;
    const snap = (v: number) => Math.round(v * px) / px;

    ctx.fillStyle = palette.inkSoft;
    ctx.textAlign = 'right';
    const every = row >= 15 ? 1 : 4;
    for (let n = 1; n <= SHOWN; n++) if (n === 1 || n % every === 0) ctx.fillText(String(n), margin.left - width / 2 - 5, yOf(n, at));

    const shades = ({ levels }: NoteOvertones, x: number, w: number) => {
      const from = snap(x - w / 2), to = snap(x + w / 2);
      levels.forEach((below, i) => {
        if (below === null) return;
        const y = snap(bottom - (i + 1) * row);
        // On the page's own ground, so that the dotted lines don't show through.
        const rect = [from, y, to - from, snap(bottom - i * row) - y - 1] as const;
        ctx.fillStyle = palette.page;
        ctx.fillRect(...rect);
        ctx.fillStyle = alpha(palette.ink, FAINTEST + (1 - FAINTEST) * strength(below));
        ctx.fillRect(...rect);
      });
    };
    // A key that stands out has all its bars, dark and on a ground of its own; of the others only large differences show, faintly.
    const bars = ({ differences, standsOut }: NoteDifferences, x: number, w: number) => {
      const from = snap(x - w / 2), to = snap(x + w / 2);
      if (standsOut) { ctx.fillStyle = palette.wash; ctx.fillRect(from, top, to - from, bottom - top); }
      differences.forEach((d, i) => {
        if (d === null) return;
        const y = snap(yOf(i + 1, at));
        ctx.fillStyle = alpha(palette.line, 0.5);
        ctx.fillRect(from, y, to - from, 1 / px);
        if (!standsOut && Math.abs(d.by) < QUIET) return;
        const tall = snap((row / 2 - 1) * Math.min(1, Math.abs(d.by) / FULL));
        ctx.fillStyle = !standsOut ? alpha(palette.line, 0.4) : d.by > 0 ? palette.ink : palette.curve;
        ctx.fillRect(from, d.by > 0 ? y - tall : y, to - from, tall);
      });
    };
    const column = comparing ? bars : shades;
    for (const n of byNote.values()) column(n, xOf(n.note), width);

    // The upper overtones of the high notes: blank, and it says why if there is room.
    let from = keyMax + 1;
    while (from > keyMin && !byNote.get(from - 1)?.drawn.slice(-3).some((l) => l !== null)) from--;
    let to = keyMax;
    // Beside the chosen note, on the side with the most room.
    if (selectedMidi !== null && selectedMidi >= from && selectedMidi <= to) { if (selectedMidi - from > to - selectedMidi) to = selectedMidi - 1; else from = selectedMidi + 1; }
    ctx.fillStyle = palette.inkSoft;
    ctx.textAlign = 'center';
    if ((to - from) * step > 90) ctx.fillText(comparing ? 'Not compared' : 'Not measured', (xOf(from) + xOf(to)) / 2, yOf(SHOWN - 1, at));

    // The "!" stands on the column, in the first blank row.
    const bangs = (of: readonly (NoteOvertones & { drawn: readonly unknown[] })[]) => drawDots(ctx, palette, of.filter((n) => n.doubtful).map((n) => ({
      note: n.note, value: Math.min(SHOWN, n.drawn.map((l) => l !== null).lastIndexOf(true) + 2), kind: 'doubtful' as const,
    })), { xOf, yOf: (n) => yOf(n, at), range: { min: 1, max: SHOWN }, top, bottom, step, selectedMidi });

    return () => {
      bangs([...byNote.values()].filter((n) => n.note !== selectedMidi));
      if (selectedMidi === null || selectedMidi < keyMin || selectedMidi > keyMax) return;
      // The chosen note in a frame, wide enough to see on a phone.
      const x = xOf(selectedMidi), w = Math.max(width, 7);
      ctx.fillStyle = palette.page;
      ctx.fillRect(x - w / 2 - 4, top - 4, w + 8, bottom - top + 7);
      const chosen = byNote.get(selectedMidi);
      if (chosen) column(chosen, x, w);
      ctx.strokeStyle = palette.ink;
      ctx.lineWidth = 2;
      ctx.strokeRect(x - w / 2 - 2.5, top - 2.5, w + 5, bottom - top + 4);
      if (chosen) bangs([chosen]);
    };
  }, [byNote, comparing, keyMin, keyMax, left, selectedMidi]);

  const say = (midi: number) => {
    const n = byNote.get(midi);
    return n ? `${comparing ? differsWords(n) : `Strongest partial: ${n.strongest}`}${n.doubtful ? ', doubtful recording' : ''}` : 'Not measured';
  };

  return (
    <PlotFrame
      keyMin={keyMin}
      keyMax={keyMax}
      left={left}
      selectedMidi={selectedMidi}
      onSelect={onSelect}
      draw={draw}
      tagY={tagY}
      caption={comparing ? <span className="whitespace-nowrap"><Sample up />stronger<span className="ml-3"><Sample up={false} />weaker</span></span> : <span className="whitespace-nowrap">Overtones, weak <span className="mx-1 inline-block h-3 w-8 sm:w-14 bg-linear-to-r from-ink/10 to-ink forced-color-adjust-none" /> strong</span>}
      about={comparing ? (
        <p className="text-sm">In a shaded column, at least half of the partials (overtones) clearly differ from those of the four keys on either side. How hard a key was played matters too.</p>
      ) : (
        <>
          <p className="text-sm">Every note is a mix of partials (overtones), and the mix makes its tone. Number 1 is the note itself, number 2 is an octave higher, and so on.</p>
          <p className="text-sm">Each note is compared with its own strongest partial, so this doesn’t show which key is louder. How hard a key was played and where the microphone stood change the picture too.</p>
          <p className="text-sm"><b>Faintest shade:</b> 40 dB or more weaker than the strongest. That can also be noise.</p>
          <p className="text-sm"><b>Blank:</b> not measured.</p>
          <p className="text-sm"><b>!</b> The recording is doubtful. It may be another note.</p>
        </>
      )}
      label={`${comparing ? 'The partials of each note against nearby keys' : 'How strong the partials of each note are'}. The arrow keys choose the note.`}
      valueText={selectedMidi === null ? 'No note' : `${midiToNoteName(selectedMidi)}, ${say(selectedMidi)}`}
      tooltip={(midi) => <><b>{midiToNoteName(midi)}</b><div>{say(midi)}</div></>}
      // On a phone as much lower than Stiffness as its tick takes, so that the bar stays where it is.
      className={phone ? 'portrait:h-87' : '@max-[60rem]:portrait:h-99'}
    />
  );
};

export default OvertonesChart;
