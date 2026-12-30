import React from 'react';
import Segmented from '../../components/Segmented';
import Tick from '../../components/Tick';
import { StretchPresets } from '../../shared/StretchPresets';
import { usePhone } from '../../shared/usePhone';
import type { Session } from '../../types';
import AgainstCurveChart from './AgainstCurveChart';
import CompareChart from './CompareChart';
import { CurveChips } from './CurveChips';
import { CurvesSheet } from './CurvesSheet';
import InTuneChart from './InTuneChart';
import OvertonesChart from './OvertonesChart';
import StiffnessChart from './StiffnessChart';
import type { CurveStatusKind } from './curveStatus';
import type { ComparePage, Graph } from './useComparePage';

const ACTION_WORDS = { analyse: 'Calculate', reanalyse: 'Recalculate', retry: 'Try again' };

/** What to do, said where the chart will be while there is none. */
const NO_CURVES: Partial<Record<CurveStatusKind, string>> = {
  needMore: 'Record more notes first.',
  notRun: 'Press Calculate to make curves from the recordings.',
  running: 'Each curve appears here when it’s ready.',
  failed: 'No curve could be calculated.',
};

const GRAPHS = [
  { value: 'pitch', label: 'Pitch' },
  { value: 'tune', label: 'In tune?' },
  { value: 'stiffness', label: 'Stiffness' },
  { value: 'overtones', label: 'Overtones' },
] as const;

const RANGE_OPTIONS = [
  { value: 'full', label: 'Full', title: 'The axis fits every line' },
  { value: 'close', label: 'Zoomed in', title: 'Lines that go far off don’t fit. Their names are at the edge' },
] as const;

const TITLES: Record<Graph, string> = { pitch: 'Cents from equal temperament', tune: 'In tune?', stiffness: 'Stiffness', overtones: 'Overtones' };

/** The answer and its bars; or what the check still needs. */
const InTune: React.FC<{ page: ComparePage; piano: Session }> = ({ page, piano }) => {
  const { checks, needs } = page.inTune;
  if (!needs) return <InTuneChart keyMin={piano.key_min} keyMax={piano.key_max} checks={checks} selectedMidi={page.selectedMidi} onSelect={page.setSelectedMidi} />;
  return (
    <div className="flex flex-wrap items-center gap-x-4 gap-y-2 py-2 @min-[60rem]:flex-1 @min-[60rem]:content-start">
      <p role="status">
        {needs.calculating ? 'Calculating the curves for this check…'
          : needs.failed && page.status.kind === 'needMore' ? 'This check needs more notes first.'
          : needs.failed ? 'The curves for this check couldn’t be calculated.'
          : needs.names.length === 0 ? 'There are no curves to check the notes against.'
          : `To check the notes, the ${needs.names.join(' and ')} stretch ${needs.names.length > 1 ? 'have' : 'has'} to be calculated first.`}
      </p>
      {/* Out-of-date curves already have a button above. */}
      {!page.status.action && page.status.kind !== 'needMore' && !needs.calculating && needs.names.length > 0 && <button type="button" className="btn btn-primary" disabled={page.busy} onClick={needs.calculate}>{needs.failed ? ACTION_WORDS.retry : ACTION_WORDS.analyse}</button>}
    </div>
  );
};

/** The notes themselves, under the bars. On a phone the selected note stands between the two. */
export const AgainstCurve: React.FC<{ page: ComparePage }> = ({ page }) => page.piano && (
  <AgainstCurveChart keyMin={page.piano.key_min} keyMax={page.piano.key_max} dots={page.inTune.dots} offset={page.inTune.offset} apart={page.inTune.apart} curveName={page.inTune.curveName} selectedMidi={page.selectedMidi} onSelect={page.setSelectedMidi} />
);

/** The controls, and under them the chart. In between only what needs attention: curves that are not up to date. */
export const ChartPanel: React.FC<{ page: ComparePage }> = ({ page }) => {
  const { status, profiles, piano, outliers, stretch } = page;
  const phone = usePhone();
  const pitch = page.graph === 'pitch';
  const noCurves = NO_CURVES[status.kind];
  return (
    // One height on a wide page: more rows of controls take from the plot, and move nothing below it.
    <section className={`flex flex-col gap-2 min-w-0 px-(--size-gutter) py-2 ${page.hasCurves ? '@min-[60rem]:min-h-(--size-compare)' : ''}`} aria-labelledby="compare-title">
      <h2 id="compare-title" className="sr-only">{TITLES[page.graph]}</h2>
      {/* Which graph, and beside it only what belongs to that graph. The switch never moves. */}
      {page.hasCurves && (
        <div className="flex flex-wrap items-center gap-x-8 gap-y-2 min-w-0">
          <Segmented label="Graph" hideLabel options={GRAPHS} value={page.graph} onChange={page.setGraph} fill={phone} />
          {pitch && phone && <CurvesSheet page={page} />}
          {pitch && !phone && stretch && <StretchPresets presets={stretch.presets} value={stretch.current} onChange={stretch.select} evenBass={stretch.evenBass} onEvenBass={stretch.setEvenBass} disabled={page.busy} />}
          {page.graph === 'overtones' && <Tick on={page.differences !== null} onClick={() => page.setWithNeighbors(page.differences === null)}>Compare with nearby keys</Tick>}
          {/* Comes and goes with a line far off, so it stands last. */}
          {pitch && outliers.length > 0 && <div className="ml-auto"><Segmented label="Range" hideLabel options={RANGE_OPTIONS} value={page.view} onChange={page.setView} /></div>}
        </div>
      )}
      {page.hasCurves && !phone && pitch && <CurveChips page={page} />}
      {/* Always there for a screen reader, which reads out what comes into it. */}
      <div className={status.text === null ? 'sr-only' : 'flex min-h-10 flex-wrap items-center gap-x-4 gap-y-2'}>
        <p role="status" className={`text-sm ${status.kind === 'failed' ? 'font-semibold' : status.kind === 'outOfDate' ? '' : 'text-ink-soft'}`}>{status.text}</p>
        {status.action && profiles.length > 0 && (
          <label className="flex items-center gap-2 text-ink-soft">
            Profile
            <select value={page.profile} className="w-auto" onChange={(e) => page.setProfile(e.target.value)} aria-label="Profile for the next calculation" title="Settings for the next calculation">
              {profiles.map((p) => <option key={p.name} value={p.name}>{p.name}</option>)}
            </select>
          </label>
        )}
        {status.action && <button type="button" disabled={page.busy} onClick={page.onAnalyse} className="btn btn-primary">{ACTION_WORDS[status.action]}</button>}
      </div>
      {page.hasCurves && piano ? (page.graph === 'tune' ? (
        <>
          <InTune page={page} piano={piano} />
          {!phone && <AgainstCurve page={page} />}
        </>
      ) : page.graph === 'overtones' ? (
        <OvertonesChart keyMin={piano.key_min} keyMax={piano.key_max} notes={page.overtones} differences={page.differences} selectedMidi={page.selectedMidi} onSelect={page.setSelectedMidi} />
      ) : !pitch ? (
        <StiffnessChart keyMin={piano.key_min} keyMax={piano.key_max} {...page.stiffness} selectedMidi={page.selectedMidi} onSelect={page.setSelectedMidi} />
      ) : (
        <CompareChart
          keyMin={piano.key_min}
          keyMax={piano.key_max}
          series={page.series}
          followed={page.followed}
          forward={page.forward}
          onPoint={page.point}
          onPick={page.pick}
          labels={page.labels}
          holdRange={page.holdRange}
          close={page.view === 'close' && outliers.length > 0}
          states={page.states}
          selectedMidi={page.selectedMidi}
          onSelect={page.setSelectedMidi}
          recorded={page.showRecorded ? page.recorded : null}
          a4={page.a4}
          pianoNote={page.pianoNote}
          pianoAbout={page.pianoAbout}
          stringBreak={page.pitchBreak}
        />
      )) : noCurves && <p className="text-ink-soft">{noCurves}</p>}
    </section>
  );
};
