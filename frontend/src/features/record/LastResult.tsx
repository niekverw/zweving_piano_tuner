import React, { useRef } from 'react';
import InfoTip from '../../components/InfoTip';
import StatusBadge from '../../components/StatusBadge';
import { OutOfDate } from '../../components/OutOfDate';
import Estimated from '../../components/Estimated';
import { checkState, NOTE_STATE_LABEL, type NoteState } from '../../components/noteState';
import { midiToNoteName } from '../../utils/midi';
import type { AnalysisResult, KeyStatus } from '../../types';
import RecentTakes from './RecentTakes';
import type { RecentVerdicts } from './recentVerdicts';
import { centsWords } from '../../shared/centsWords';
import { stringsApartText } from '../../shared/stringsApart';
import { bConfidenceOf, formatB } from '../../shared/formatB';
import { detailRows, missingBNote, resultReason } from './resultWords';
import { atPitch, usePianoA4 } from '../../shared/pianoPitch';

/** The columns of the field above: its first and last are kept, the middle one is halved. */
const COLUMNS = '@min-[880px]:grid-cols-[240px_minmax(0,1fr)_minmax(0,1fr)_360px] @min-[1340px]:grid-cols-[270px_minmax(0,1fr)_minmax(0,1fr)_420px]';

interface FigureProps {
  label: string;
  tip?: string;
  /** Null is "Not measured". */
  value: string | null;
  unit?: string;
  margin?: string | null;
  small?: string | null;
  /** An estimate has "≈" before it. */
  estimated?: boolean;
}

const Figure: React.FC<FigureProps> = ({ label, tip, value, unit, margin, small, estimated = false }) => (
  <div className="min-w-0">
    <dt className="flex min-h-10 items-end gap-x-2 text-sm text-ink-soft @min-[880px]:min-h-6 @min-[880px]:items-center">{label}{tip && <InfoTip text={tip} label={`About ${label}`} />}</dt>
    <dd>
      {value === null
        ? <span className="text-xl leading-11 font-semibold">Not measured</span>
        : (
          <span className="text-xl leading-11 font-semibold @min-[880px]:text-2xl">
            <span className="whitespace-nowrap">{estimated && '≈ '}{value}</span>
            {margin && <> <span className="whitespace-nowrap">{margin}</span></>}
          </span>
        )}
      {value !== null && unit && <span className="ml-1 text-sm text-ink-soft">{unit}</span>}
      {small && <span className="block text-sm text-ink-soft @min-[880px]:ml-2 @min-[880px]:inline">{small}</span>}
    </dd>
  </div>
);

/** Why the note did not pass, or what there is to remark. Nothing for one that passed. */
const Reasons: React.FC<{ state: NoteState; result: AnalysisResult; apart: number | null }> = ({ state, result, apart }) => {
  const reason = resultReason(result, state);
  return (
    <div className="flex max-w-reading flex-col gap-1">
      {reason && <p>{reason} The recommended curve doesn’t use this recording.</p>}
      {(result.f0_estimated === true || result.out_of_date) && <p className="flex flex-wrap gap-x-4">{result.f0_estimated === true && <Estimated sign />}<OutOfDate value={result.out_of_date} /></p>}
      {apart !== null && <p><span className="tag mr-2">Remark</span>{stringsApartText(apart)}</p>}
    </div>
  );
};

/** What the analysis measured: the figures, and everything else under Details. */
const Figures: React.FC<{ midi: number; result: AnalysisResult }> = ({ midi, result }) => {
  const { f0_hz: f0, B, decay_tau_s: decay } = result;
  const estimated = result.f0_estimated === true;
  const confidence = bConfidenceOf(result);
  const a4 = usePianoA4();
  const cents = centsWords(atPitch(result, a4));
  const details = detailRows(midi, result);
  return (
    <>
      <dl className={`grid grid-cols-2 gap-x-(--size-gap) gap-y-2 border-t pt-2 ${COLUMNS}`}>
        <Figure
          label="From equal temperament" unit="¢" value={cents?.value ?? null} margin={cents?.margin} estimated={estimated}
          tip={`How far the recording is from equal temperament, the plain scale (A4 = ${a4} Hz), in cents: hundredths of a semitone. The curve on Analyze says where it should be. ≈ means it’s an estimate. ± is the margin, shown from 1 cent.`}
        />
        <Figure
          label="Frequency" unit="Hz" estimated={estimated}
          value={f0 === null ? null : f0.toFixed(f0 > 1000 ? 1 : 2)}
        />
        <Figure
          label="Stiffness (B)" value={B === null ? null : formatB(B)}
          small={confidence === 'low' ? 'uncertain' : missingBNote(result)}
          tip="How much the stiffness of the string raises its partials (overtones). “Uncertain” means that only four or five were found. With fewer, a typical value is used."
        />
        <Figure
          label="Decay" unit="s" value={decay === null ? null : decay.toFixed(2)}
          tip="How long the note takes to fall to about a third of its loudness."
        />
      </dl>

        <div className="border-t pt-2">
          {/* The sheet of a phone has the word as its title. */}
          <h3 className="in-[[role=dialog]]:sr-only">Details</h3>
          {/* The values stand where the figures above start, close to their labels. */}
          <dl className={`grid gap-x-(--size-gap) ${COLUMNS}`}>
            {details.map((d) => (
              <div key={d.label} className="col-span-2 grid min-h-6 grid-cols-[minmax(0,1fr)_auto] items-center gap-x-(--size-gap) text-sm @min-[880px]:grid-cols-subgrid">
                <dt className="flex items-center gap-2 text-ink-soft">{d.label}{d.tip && <InfoTip text={d.tip} label={`About ${d.label}`} />}</dt>
                <dd>{d.value}</dd>
              </div>
            ))}
          </dl>
        </div>
    </>
  );
};

interface LastResultProps {
  midi: number | null;
  status: KeyStatus | undefined;
  result: AnalysisResult | undefined;
  note: NoteState;
  /** False until the piano's results have arrived. */
  loaded: boolean;
  /** Cents between two strings of the note; null when nothing was noticed. */
  apart: number | null;
  /** Takes of other notes whose verdict could be missed. */
  verdicts: RecentVerdicts;
  onSelect: (midi: number) => void;
}

/** The heading: the note and its verdict, or why there is none yet. */
function headline({ midi, status, result, note, loaded }: LastResultProps): React.ReactNode {
  if (midi === null) return 'Choose a key to see its result.';
  const name = midiToNoteName(midi);
  if (note === 'analysing') return `Analyzing ${name}…`;
  if (result && status) {
    const word = NOTE_STATE_LABEL[checkState(note)];
    return <StatusBadge state={note}>{name} — {word[0].toUpperCase() + word.slice(1)}</StatusBadge>;
  }
  if (!loaded || result) return 'Loading the result…';
  if (!status) return `${name} hasn’t been recorded yet.`;
  return `No result for ${name}.`;
}

/** What is known about the selected note's last recording. */
const LastResult: React.FC<LastResultProps> = (props) => {
  const heading = useRef<HTMLHeadingElement>(null);
  const { midi, status, note } = props;
  const result = note !== 'analysing' && status ? props.result : undefined;
  return (
    <section aria-label="Last result" className="@container flex flex-col gap-3 px-(--size-gutter) pt-3 pb-6">
      <div className="grid min-h-10 grid-cols-[minmax(0,1fr)_auto] gap-x-(--size-gap) gap-y-2 @min-[880px]:grid-cols-[240px_minmax(0,1fr)_360px] @min-[1340px]:grid-cols-[270px_minmax(0,1fr)_420px]">
        <h2 ref={heading} tabIndex={-1} className={`flex min-h-10 items-center self-start text-base ${midi !== null && result ? '' : 'font-normal text-ink-soft @min-[880px]:col-span-2'}`}>{headline(props)}</h2>
        {midi !== null && result && <div className="order-last col-span-2 min-w-0 empty:hidden @min-[880px]:order-none @min-[880px]:col-span-1 @min-[880px]:pt-2"><Reasons state={note} result={result} apart={props.apart} /></div>}
        <div className="flex items-start justify-end gap-2">
          <RecentTakes {...props.verdicts} onSelect={props.onSelect} fallback={heading} className="min-w-0 grow" />
        </div>
      </div>
      {midi !== null && result && <Figures midi={midi} result={result} />}
    </section>
  );
};

export default LastResult;
