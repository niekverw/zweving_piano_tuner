import React from 'react';
import Estimated from '../../components/Estimated';
import Field from '../../components/Field';
import { LineSample } from '../../components/LineSample';
import StatusBadge from '../../components/StatusBadge';
import { getMethod } from '../../methods';
import type { NoteDetail } from './compareNote';
import { fmtCents } from './fmtCents';
import type { NoteCheck, NoteVerdict } from './inTune';
import { differenceWords, FULL, levelWords, SHOWN, strength, type Difference, type NoteOvertones } from './overtones';
import type { Graph } from './useComparePage';

/** `hz` left out: there is no column for it. */
const Row: React.FC<{ name: React.ReactNode; value: string | null; unit?: string; hz?: number | null }> = ({ name, value, unit, hz }) => (
  <li className={`grid ${hz === undefined ? 'grid-cols-[minmax(0,1fr)_auto]' : 'grid-cols-[minmax(0,1fr)_auto_5rem]'} gap-x-3 items-center min-h-8 not-first:border-t`}>
    <span className="flex items-center gap-2 min-w-0">{name}</span>
    <span className="text-right whitespace-nowrap"><b className="text-lg">{value ?? '–'}</b>{value !== null && unit && <span className="text-sm text-ink-soft ml-1">{unit}</span>}</span>
    {hz !== undefined && <span className="text-right text-sm text-ink-soft whitespace-nowrap">{hz === null ? '' : `${hz.toFixed(1)} Hz`}</span>}
  </li>
);

/** A bar per overtone, as high as it is strong; a dash where it wasn't measured. */
const OvertoneBars: React.FC<{ of: NoteOvertones | undefined }> = ({ of }) => Array.from({ length: SHOWN }, (_, i) => {
  const below = of?.levels[i] ?? null;
  return (
    <li key={i} className="flex min-w-0 flex-1 flex-col justify-end text-center">
      <span aria-hidden="true" className={below === null ? 'text-xs text-ink-soft' : 'mx-auto w-full max-w-5 rounded-t-[3px] bg-ink forced-color-adjust-none'} style={below === null ? undefined : { height: 3 + 41 * strength(below) }}>{below === null && '–'}</span>
      <span aria-hidden="true" className="border-t text-xs">{i + 1}</span>
      <span className="sr-only">{i + 1}: {levelWords(below)}</span>
    </li>
  );
});

/** The same against the neighbors: up from the middle is stronger, down is weaker. */
const DifferenceBars: React.FC<{ of: readonly (Difference | null)[] }> = ({ of }) => Array.from({ length: SHOWN }, (_, i) => {
  const d = of[i] ?? null;
  const height = d && Math.max(1, 21 * Math.min(1, Math.abs(d.by) / FULL));
  return (
    <li key={i} className="min-w-0 flex-1 text-center">
      <span aria-hidden="true" className="relative block h-11">
        {d === null ? <span className="absolute inset-x-0 top-3 text-xs text-ink-soft">–</span> : (
          <>
            <span className="absolute inset-x-0 top-1/2 border-t border-line" />
            <span className={`absolute inset-x-0 mx-auto max-w-5 forced-color-adjust-none bg-ink ${d.by > 0 ? 'bottom-1/2 rounded-t-[3px]' : 'top-1/2 rounded-b-[3px]'}`} style={{ height: height ?? 0 }} />
          </>
        )}
      </span>
      <span aria-hidden="true" className="block text-xs">{i + 1}</span>
      <span className="sr-only">{i + 1}: {differenceWords(d)}</span>
    </li>
  );
});

const FITTED_LINE = { width: 2, dash: 'none', marker: 'none', markerFilled: false } as const;

/**
 * The selected note: how its recording was judged, and under Pitch its pitch as recorded and what the curve used for
 * tuning asks for, under Stiffness its B and that of the fitted line, under Overtones a bar for each (against its neighbors while the graph is, `differences`). Under "In tune?" what was found (`verdict`), in the place of the recording.
 */
export const NoteField: React.FC<{ detail: NoteDetail | null; followed: string | null; graph: Graph; verdict: (NoteVerdict & { check: NoteCheck | undefined }) | null; overtones: NoteOvertones | undefined; differences: readonly (Difference | null)[] | null }> = ({ detail, followed, graph, verdict, overtones, differences }) => {
  const found = graph === 'tune' ? verdict : null;
  const state = found ? (found.check ? 'act' : 'wait') : detail?.field ?? 'act';
  const sentence = found ? found.sentence : detail?.sentence;
  return (
    <Field state={state} aria-label="Selected note" className="note-field @container min-w-0" style={{ '--sample-ground': `var(--color-field-${state})` } as React.CSSProperties}>
      {!detail ? <p>Choose a note on the chart or the keyboard to read its values.</p> : (
        <div className="grid gap-x-(--size-gap) gap-y-3 @min-[60rem]:grid-cols-[minmax(0,1fr)_27rem] items-start">
          <div className="flex items-start gap-4 min-w-0">
            <p className="text-note font-bold h-16 overflow-clip shrink-0 min-w-32">{detail.name}</p>
            <div className="flex flex-col gap-1 min-w-0">
              <p className="flex flex-wrap items-center gap-x-2">{found ? <b>{found.word}</b> : <StatusBadge state={detail.state} />}{!found && detail.remark && <span className="tag">Remark</span>}</p>
              {sentence && <p className="text-sm">{sentence}</p>}
            </div>
          </div>
          <ul aria-label={`${graph === 'overtones' ? 'Partials of' : 'Values at'} ${detail.name}`} className={`min-w-0 ${graph === 'overtones' ? 'flex h-16' : ''}`}>
            {graph === 'pitch' ? (
              <>
                <Row name={<><b>As recorded</b>{detail.asRecorded.estimated && <span className="text-sm text-ink-soft"><Estimated /></span>}</>} value={detail.asRecorded.text} unit="¢" hz={detail.asRecorded.hz} />
                <Row name={<>{followed !== null && getMethod(followed) && <LineSample method={getMethod(followed)} ink />}Tune to</>} value={detail.tuneTo && fmtCents(detail.tuneTo.cents)} unit="¢" hz={detail.tuneTo?.hz ?? null} />
              </>
            ) : graph === 'tune' ? (
              <>
                <Row name="Gap between its strings" value={found?.check?.strings ? `about ${found.check.strings}` : null} unit="¢" />
                <Row name="Off from its octaves, fifths and fourths" value={found?.check && found.check.around !== null ? fmtCents(found.check.around) : null} unit="¢" />
              </>
            ) : graph === 'overtones' ? (differences ? <DifferenceBars of={differences} /> : <OvertoneBars of={overtones} />) : (
              <>
                <Row name={<><b>Measured stiffness (B)</b>{detail.stiffness.lowConfidence && <span className="text-sm text-ink-soft">uncertain</span>}</>} value={detail.stiffness.measured} />
                <Row name={<><LineSample method={FITTED_LINE} ink />Stiffness line</>} value={detail.stiffness.fitted} />
              </>
            )}
          </ul>
        </div>
      )}
    </Field>
  );
};
