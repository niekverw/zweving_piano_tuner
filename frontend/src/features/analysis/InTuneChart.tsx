import React, { useCallback, useMemo } from 'react';
import type { Palette } from '../../shared/useCanvas';
import { usePhone } from '../../shared/usePhone';
import { alpha } from '../../theme';
import { midiToNoteName } from '../../utils/midi';
import { answer, LIMIT, type Cause, type NoteCheck } from './inTune';
import PlotFrame, { type PlotGeometry } from './PlotFrame';

/** Room for the value labels; the same in the graph below, so that the keys stand under each other. */
export const leftOf = (phone: boolean) => (phone ? 28 : 36);

/** One scale for every piano, so that two can be compared by eye. */
const TOP = 15;
const GRID = [10, 15];

const plotTop = (at: PlotGeometry) => at.margin.top + Math.max(28, at.captionHeight + 4);
const yOf = (cents: number, at: PlotGeometry) => at.bottom - (Math.min(cents, TOP) / TOP) * (at.bottom - plotTop(at));
/** A note with nothing found still has a low bar: it was checked. */
const barTop = (cents: number, at: PlotGeometry) => Math.min(yOf(cents, at), at.bottom - 4);

const SWATCH: Record<Cause | 'none', string> = { strings: 'h-4 bg-ink', around: 'h-4 bg-curve', none: 'h-1.5 bg-curve/40' };
/** A bar as in the graph: a word for its shade would be wrong in the other theme. */
const Swatch: React.FC<{ cause: Cause | 'none' }> = ({ cause }) => (
  <span aria-hidden="true" className={`mr-2 inline-block w-3 -mb-0.5 rounded-t-[3px] forced-color-adjust-none ${SWATCH[cause]}`} />
);

interface InTuneChartProps {
  keyMin: number;
  keyMax: number;
  checks: readonly NoteCheck[];
  selectedMidi: number | null;
  onSelect: (midi: number) => void;
}

/** The answer in a sentence, and one bar per checked note: how far it is out of tune, and why. */
const InTuneChart: React.FC<InTuneChartProps> = ({ keyMin, keyMax, checks, selectedMidi, onSelect }) => {
  const phone = usePhone();
  const byNote = useMemo(() => new Map(checks.map((c) => [c.note, c])), [checks]);
  const { text, advice } = answer(checks);
  const strings = checks.filter((c) => c.cause === 'strings').length;
  const around = checks.filter((c) => c.cause === 'around').length;

  const draw = useCallback((ctx: CanvasRenderingContext2D, palette: Palette, at: PlotGeometry) => {
    const { margin, plotW, bottom, xOf, step } = at;
    const line = (cents: number) => { const y = Math.round(yOf(cents, at)) + 0.5; ctx.beginPath(); ctx.moveTo(margin.left, y); ctx.lineTo(margin.left + plotW, y); ctx.stroke(); };
    ctx.lineWidth = 1;
    ctx.strokeStyle = palette.grid;
    ctx.setLineDash([1, 4]);
    GRID.forEach(line);
    ctx.setLineDash([]);
    ctx.fillStyle = palette.inkSoft;
    ctx.textAlign = 'right';
    for (const cents of [LIMIT, ...GRID]) ctx.fillText(String(cents), margin.left - 6, yOf(cents, at));

    const w = Math.max(2, Math.min(11, step - 2));
    for (const c of checks) {
      const x = xOf(c.note), y = barTop(c.cents, at), r = Math.min(3, w / 2);
      ctx.fillStyle = c.cause === 'strings' ? palette.ink : c.cause === 'around' ? palette.curve : alpha(palette.curve, 0.4);
      ctx.beginPath();
      // Beyond the scale the bar ends in a point.
      if (c.cents > TOP) { ctx.moveTo(x, y - 8); ctx.lineTo(x + w / 2, y); ctx.lineTo(x + w / 2, bottom); ctx.lineTo(x - w / 2, bottom); ctx.lineTo(x - w / 2, y); } else ctx.roundRect(x - w / 2, y, w, bottom - y, [r, r, 0, 0]);
      ctx.fill();
    }
    // From here on a note is out of tune.
    ctx.strokeStyle = palette.line;
    line(LIMIT);

    // Where nothing was checked it says so, if there is room.
    ctx.fillStyle = palette.inkSoft;
    ctx.textAlign = 'center';
    const known = [keyMin - 1, ...byNote.keys(), keyMax + 1];
    for (let i = 1; i < known.length; i++) {
      const from = known[i - 1] + 1, to = known[i] - 1;
      const room = (to - from + 1) * step, mid = (xOf(from) + xOf(to)) / 2;
      if (room > 84) ctx.fillText('Not checked', mid, bottom - 10);
      else if (room > 50) { ctx.fillText('Not', mid, bottom - 26); ctx.fillText('checked', mid, bottom - 10); }
    }
    return () => {};
  }, [checks, byNote, keyMin, keyMax]);

  // Over the bar and those beside it: a line over the whole height would read as a tall bar.
  const tagY = useCallback((midi: number, at: PlotGeometry) => {
    const topOf = (c: NoteCheck) => barTop(c.cents, at) - (c.cents > TOP ? 8 : 0);
    const near = checks.filter((c) => Math.abs(c.note - midi) * at.step < 26).map(topOf);
    const own = byNote.get(midi);
    // Without a bar it stands clear of "Not checked".
    const tag = Math.min(at.bottom - (own ? 4 : 34), ...near) - 6;
    return { tag, point: own ? topOf(own) - 3 : tag };
  }, [checks, byNote]);

  const say = (midi: number) => {
    const c = byNote.get(midi);
    if (!c) return 'Not checked';
    if (c.cause === 'strings') return `Two strings about ${c.strings} ¢ apart`;
    return c.cause === 'around' ? `About ${Math.round(c.cents)} ¢ too ${c.around! > 0 ? 'high' : 'low'}` : 'Nothing found';
  };

  return (
    <>
      <div className="flex flex-wrap items-baseline gap-x-6 gap-y-1 pt-2">
        <h3 className="text-xl">{text}</h3>
        {strings > 0 && <span><Swatch cause="strings" />{strings} with strings that don’t match</span>}
        {around > 0 && <span><Swatch cause="around" />{around} too high or too low for {around === 1 ? 'its' : 'their'} octaves, fifths and fourths</span>}
        <span className="text-sm text-ink-soft">{checks.length} of {keyMax - keyMin + 1} notes checked</span>
        {advice && <p className="w-full text-sm">{advice}</p>}
      </div>
      <PlotFrame
        keyMin={keyMin}
        keyMax={keyMax}
        left={leftOf(phone)}
        selectedMidi={selectedMidi}
        onSelect={onSelect}
        draw={draw}
        tagY={tagY}
        caption="Cents out of tune"
        about={(
          <>
            <p className="text-sm"><Swatch cause="strings" />Two strings of the note don’t match. The app misses many small differences. In our test it found about 3 in 10 differences of 5 cents, 7 in 10 of 7 cents and 8 in 10 of 10 cents.</p>
            <p className="text-sm"><Swatch cause="around" />The note is too high or too low for its octaves, fifths and fourths. The app takes the stretch into account, and also how far the whole piano is too low or too high.</p>
            <p className="text-sm"><Swatch cause="none" />Nothing of 5 cents or more was found. That doesn’t prove the note is in tune.</p>
            <p className="text-sm">Not checked: notes below C2, notes with an estimated or doubtful pitch, and notes with too few others to compare with. “Recording OK” at a key doesn’t mean that the note is in tune.</p>
            {checks.some((c) => c.cents > TOP) && <p className="text-sm">A bar with a point is too tall for the chart.</p>}
          </>
        )}
        label="How far each note is out of tune. The arrow keys choose the note."
        valueText={selectedMidi === null ? 'No note' : `${midiToNoteName(selectedMidi)}, ${say(selectedMidi)}`}
        tooltip={(midi) => <><b>{midiToNoteName(midi)}</b><div>{say(midi)}</div></>}
        className="@min-[60rem]:mt-0!"
      />
    </>
  );
};

export default InTuneChart;
