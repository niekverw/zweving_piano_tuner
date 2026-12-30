import React, { useMemo, type RefObject } from 'react';
import { useSessionStore } from '../../stores/session';
import { midiToNoteName } from '../../utils/midi';
import { keyB } from './keyB';
import type { TuneTarget } from './useTuneTarget';
import { computeBeatRates, coincidentPairs, INTERVALS, type BeatRateRow, type IntervalSource } from './beatRates';
import { liveBeatCell, LIVE_MIN_BEAT_HZ, LIVE_MAX_BEAT_HZ } from './beatNsdf';
import { usePartialEnvelopes, type EnvelopeHistory } from './usePartialEnvelopes';
import PartialEnvelopeCanvas from './PartialEnvelopeCanvas';
import LoudnessCanvas from './LoudnessCanvas';
import type { LoudnessSample } from './useLoudness';

export interface BeatTable {
  /** Null without a B or a target of the note; `why` then says which. */
  rows: BeatRateRow[] | null;
  why: string | null;
  /** The rates heard, in the order of INTERVALS. */
  live: (number | null | undefined)[];
}

/** How fast each interval should beat at the target, and the envelopes the live column is read from. */
export function useBeatTable(
  midi: number, analyser: AnalyserNode | null, resetKey: string, { active, targetHz, targetCentsOf, a4 }: TuneTarget,
): BeatTable & { envelopes: EnvelopeHistory[] } {
  const analysisResults = useSessionStore((s) => s.analysisResults);
  const loaded = useSessionStore((s) => s.analysisResultsLoaded);
  const keyStatuses = useSessionStore((s) => s.keyStatuses);
  const runs = useSessionStore((s) => s.tuningRuns);

  // The B that the meter uses for these keys. Never an assumed one.
  const bMap = useMemo(() => {
    const map: Record<number, number> = {};
    for (const m of [midi, ...INTERVALS.map((i) => midi + i.semitones)]) {
      const b = keyB(m, runs, keyStatuses[m] === 'suspect' ? null : analysisResults[m] ?? null);
      if (b !== null) map[m] = b;
    }
    return map;
  }, [midi, runs, keyStatuses, analysisResults]);

  const B = bMap[midi] ?? null;
  const source: IntervalSource | null = targetHz !== null && B !== null
    ? { midi, f0: targetHz, B, a4, upperBMap: bMap, upperTargetCents: targetCentsOf }
    : null;

  // KNOWN LIMIT: the Live column needs a long steady tone (about 8 s of envelope), so on real piano notes of
  // 4 s or less it is often blank. Its timing is deliberately left as is for now.
  const envelopes = usePartialEnvelopes(analyser, source ? coincidentPairs(source) : [], resetKey);
  const rows = source ? computeBeatRates(source) : null;
  const why = rows ? null
    : active === null ? 'Loading curves…'
      : targetHz === null ? 'The chosen curve has no value for this note.'
        : !loaded ? 'Loading the result…'
          : 'Record this note first to see its beat rates.';
  return { rows, why, live: envelopes.map((e) => e.measuredBeatHz), envelopes };
}

const LiveCell: React.FC<{ measured: number | null; theory: number | null; heard: boolean }> = ({ measured, theory, heard }) => {
  const cell = liveBeatCell(measured, theory, heard);
  if (cell.kind === 'rate') return <>{cell.hz.toFixed(2)}</>;
  if (cell.kind === 'below') return <span className="text-ink-soft" title="Too slow to measure live">&lt;{LIVE_MIN_BEAT_HZ}</span>;
  return cell.kind === 'none'
    ? <span className="text-ink-soft" title="No steady tone yet">—</span>
    : <span className="text-ink-soft" title="Too fast to measure live">&gt;{LIVE_MAX_BEAT_HZ}</span>;
};

interface LiveProps {
  table: BeatTable;
  active: boolean;
  /** A tone is being heard now (the same rule as for the big number). */
  heard: boolean;
}

const LiveRate: React.FC<LiveProps & { index: number }> = ({ table, active, heard, index }) => {
  const theory = table.rows?.[index].beatRateHz ?? null;
  return theory === null ? <>—</> : <LiveCell measured={active ? table.live[index] ?? null : null} theory={theory} heard={heard} />;
};

const SHORT = ['Oct', '5th', '4th', 'Maj 3', 'Min 3'];

/** The live rates alone, side by side. */
export const BeatRatesLine: React.FC<LiveProps> = (props) => (
  <span className="flex h-full items-center justify-between text-left text-sm leading-5">
    {INTERVALS.map(({ name }, i) => (
      <span key={name}><span className="block text-ink-soft">{SHORT[i]}</span><LiveRate {...props} index={i} /></span>
    ))}
  </span>
);

const Trace: React.FC<{ history: EnvelopeHistory | undefined; active: boolean; normalized?: boolean }> = ({ history, active, normalized }) => (
  <span className="beat-trace">{history && active && <PartialEnvelopeCanvas history={history} normalized={normalized} />}</span>
);

type TableProps = LiveProps & {
  midi: number;
  /** The drawings behind the live numbers; without them the table has only its numbers. */
  traces?: { envelopes: EnvelopeHistory[]; loudness: RefObject<LoudnessSample[]> };
};

/** How fast each interval should beat at the target, and how fast it is heard to beat. */
export const BeatRatesTable: React.FC<TableProps> = ({ midi, traces, ...live }) => (
  <table className="beat-table">
    <colgroup>
      {traces ? <><col className="w-36 max-md:w-25" /><col className="w-18 max-md:w-14" /><col className="w-18 max-md:w-12" /><col /><col /><col /></> : <><col className="w-1/2" /><col /><col /></>}
    </colgroup>
    <thead>
      <tr>
        <th className="text-left">Interval</th>
        <th className="text-right" title="Calculated, in beats per second">Theory</th>
        <th className="text-right">Live</th>
        {traces && (
          <>
            <th className="text-left" title="Strong line: the lower note's partial. Weak line: the upper note's.">Partials</th>
            <th className="text-left">Decay removed</th>
            <th className="text-left">Loudness</th>
          </>
        )}
      </tr>
    </thead>
    <tbody>
      {INTERVALS.map(({ name, ratio, semitones }, i) => {
        const theory = live.table.rows?.[i].beatRateHz ?? null;
        return (
          <tr key={name}>
            <th scope="row" className="text-left">
              {name} <span className="font-normal text-ink-soft" title={`${ratio} with ${midiToNoteName(midi + semitones)}`}>{midiToNoteName(midi + semitones)}</span>
            </th>
            <td className="text-right">{theory === null ? '—' : theory.toFixed(theory < 100 ? 2 : 1)}</td>
            <td className="text-right"><LiveRate {...live} index={i} /></td>
            {traces && (
              <>
                <td aria-hidden="true"><Trace history={traces.envelopes[i]} active={live.active} /></td>
                <td aria-hidden="true"><Trace history={traces.envelopes[i]} active={live.active} normalized /></td>
                <td aria-hidden="true"><span className="beat-trace"><LoudnessCanvas loudness={traces.loudness} active={live.active} compact /></span></td>
              </>
            )}
          </tr>
        );
      })}
    </tbody>
  </table>
);

/** The table with its drawings, and why it is empty when it is. */
const BeatRates: React.FC<Omit<TableProps, 'traces'> & Required<Pick<TableProps, 'traces'>>> = (props) => (
  <>
    <BeatRatesTable {...props} />
    {props.table.why && <p className="mt-1 text-sm text-ink-soft">{props.table.why}</p>}
  </>
);

export default BeatRates;
