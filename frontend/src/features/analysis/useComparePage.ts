import { useState } from 'react';
import { useProfiles } from '../../stores/profiles';
import { useSessionStore } from '../../stores/session';
import { estimatedNotes, notMeasuredNotes, noteState, type NoteState } from '../../components/noteState';
import { offeredIds, recommendedId } from '../../methods';
import { useSettings } from '../../stores/settings';
import { latestRunsByAlgorithm } from '../../methods/runs';
import { presetName, selectableProfiles, showProfilePicker } from '../../shared/profiles';
import { useStretch } from '../../shared/useStretch';
import type { NoteMap } from '../../types';
import { choiceLabel, ET_ID, followedCurveName, REFERENCE_ID } from '../../shared/targetChoice';
import { markedKeys } from '../../shared/firstKeys';
import { stringsApart } from '../../shared/stringsApart';
import { useTuneChoice } from '../../shared/useTuneChoice';
import { outlierIds } from './chartMath';
import { useCompareChoice } from './compareChoice';
import { compareData, pianoOff, pianoOffAboutText, pianoOffText, recordedDots, stiffnessData } from './compareData';
import { noteDetail } from './compareNote';
import { againstCurve, checkNotes, noteVerdict, stretchCurves } from './inTune';
import { againstNeighbors, overtones } from './overtones';
import { curveStatus, methodState } from './curveStatus';
import { atPitch, usePianoA4 } from '../../shared/pianoPitch';

export type Graph = 'pitch' | 'tune' | 'stiffness' | 'overtones';

/** Everything the Compare page knows and can do. The page and its parts only lay it out. */
export function useComparePage() {
  const {
    currentSession, keyStatuses, analysisResults, analysisResultsLoaded, tuningRuns, recordingVersions, tuningRunsLoaded,
    analysing, analyse, remeasuring, selectedMidi, setSelectedMidi, triedOnly,
  } = useSessionStore();
  const pianoId = currentSession?.id ?? null;
  const a4 = usePianoA4();

  const [running, setRunning] = useState(false);
  const profiles = useProfiles((st) => st.list);
  const [profile, setProfile] = useState('default');
  // Only a profile that can still be picked is sent; otherwise the backend default applies.
  const chosenProfile = showProfilePicker(profiles) && profile !== 'default' && selectableProfiles(profiles).some((p) => p.name === profile) ? profile : undefined;

  const storedChoice = useCompareChoice((st) => (pianoId !== null ? st.byPiano[pianoId] : undefined));
  const setChoice = useCompareChoice((st) => st.choose);

  // Stretch presets apply to one method (the Zweving curve); the choice is remembered per piano.
  const stretch = useStretch();
  const [compareStretches, setCompareStretches] = useState(false);
  const profileFor = (alg: string): string | undefined => {
    if (stretch.presets.length === 0) return chosenProfile;
    return alg === stretch.methodId && stretch.current !== stretch.defaultProfile ? stretch.current : undefined;
  };
  const whileRunning = async (change: () => Promise<void>) => {
    setRunning(true);
    try { await change(); } finally { setRunning(false); }
  };

  // The curves are calculated from what is stored: a take that was only tried is not in them.
  const recordedCount = Object.entries(keyStatuses).filter(([note, s]) => (s === 'done' || s === 'suspect') && !triedOnly.includes(Number(note))).length;
  // As many as are marked to record first: twelve, fewer on a short keyboard.
  const neededCount = currentSession ? markedKeys(currentSession).length : 0;
  const busy = running || analysing !== null || remeasuring !== null || recordedCount < neededCount;

  // Out of date comes from the server's own flag on each run and each note analysis, plus recordings newer than the last run.
  const outOfDateResults = Object.values(analysisResults).filter((r) => r.out_of_date === true).length;
  const status = curveStatus({ mine: currentSession?.mine, loaded: tuningRunsLoaded, notesLoaded: analysisResultsLoaded, runs: tuningRuns, preferred: stretch.preferred, defaultProfile: stretch.defaultProfile, offeredIds: offeredIds(), outOfDateResults, remeasuring, recordingVersions, recordedCount, neededCount });

  const latest = latestRunsByAlgorithm(tuningRuns, stretch.preferred, stretch.defaultProfile);
  const data = compareData({ pool: tuningRuns, stretch, stored: storedChoice, compareStretches });
  const { visibleIds } = data;
  const choose = (ids: string[]) => { if (pianoId !== null) setChoice(pianoId, ids); };
  // The stretch belongs to one method: using its controls draws that method's line.
  const fitOn = !!stretch.methodId && visibleIds.includes(stretch.methodId);
  const showFit = () => { if (stretch.methodId && !fitOn) choose([...visibleIds, stretch.methodId]); };

  // The curve the meter on Tune uses: the same choice as there.
  const tune = useTuneChoice(stretch, !tuningRunsLoaded);
  const followedName = tune.active === null ? null : choiceLabel(tune.active);

  // One curve can come forward: the one pointed at or focused, otherwise the one selected.
  const [pointed, setPointed] = useState<string | null>(null);
  const [picked, setPicked] = useState<string | null>(null);

  const [view, setView] = useState<'full' | 'close'>('full');
  const outliers = outlierIds(data.series);

  const notMeasured = notMeasuredNotes(keyStatuses, analysisResults);
  const estimated = estimatedNotes(analysisResults);
  const states: NoteMap<NoteState> = {};
  for (const [note, st] of Object.entries(keyStatuses)) {
    const m = Number(note);
    states[m] = noteState({ status: st, notMeasured: notMeasured.has(m), estimated: estimated.has(m) });
  }

  // Pitch on every visit; whether the recordings are drawn over it is remembered.
  const [graph, setGraph] = useState<Graph>('pitch');
  const [withNeighbors, setWithNeighbors] = useState(false);
  const showRecorded = useSettings((st) => st.compareRecorded);
  const setSetting = useSettings((st) => st.set);
  const fitMethod = stretch.methodId ?? recommendedId();
  const recorded = recordedDots(Object.fromEntries(Object.entries(analysisResults).map(([note, r]) => [note, atPitch(r, a4)])), states);
  // Against what Tune follows, drawn or not; equal temperament is zero everywhere.
  const followedCurve = tune.active === ET_ID ? Object.fromEntries(recorded.map((d) => [d.note, 0])) : tune.active === null ? undefined : data.curves[tune.active]?.values;
  const off = followedCurve ? pianoOff(recorded, followedCurve, a4) : null;
  const tones = overtones(analysisResults, states);
  const stiffness = stiffnessData(analysisResults, states, fitMethod ? data.drawn[fitMethod] : undefined);

  // "In tune?": against every stretch of the fit, so that the answer doesn't hang on the chosen one.
  const onPiano = (note: number) => !!currentSession && note >= currentSession.key_min && note <= currentSession.key_max;
  const apart: NoteMap<number> = {};
  for (const note of Object.keys(analysisResults).map(Number).filter(onPiano)) {
    const cents = stringsApart(note, analysisResults[note], states[note], currentSession);
    if (cents !== null) apart[note] = cents;
  }
  const notes = recorded.filter((d) => onPiano(d.note));
  const stretches = stretchCurves(stretch.all, (name) => stretch.runOf(tuningRuns, name));
  const fitRuns = tuningRuns.filter((r) => r.algorithm === stretch.methodId);
  const ready = stretches.curves.length > 0 && stretches.missing.length === 0;
  // Without those curves only what the strings say.
  const checks = checkNotes(notes, ready ? stretches.curves : [], apart);
  const inTune = {
    checks,
    apart,
    ...againstCurve(notes, (fitMethod && data.curves[fitMethod]?.values) || {}),
    curveName: fitMethod ? data.labels[fitMethod] ?? choiceLabel(fitMethod) : '',
    /** The stretches the check can't do without; null when it has them. */
    needs: ready ? null : {
      names: stretches.missing.map(presetName),
      calculating: running || analysing !== null || fitRuns.some((r) => r.status === 'pending' || r.status === 'running'),
      failed: fitRuns.some((r) => r.status === 'failed' && stretches.missing.some((p) => p.name === r.profile)),
      // On your own piano one run brings the other stretches along, and asking for them too is refused.
      calculate: () => { void analyse((currentSession?.mine ? stretches.missing.slice(0, 1) : stretches.missing).map((p) => ({ algorithm: stretch.methodId!, profile: p.name }))); },
    },
  };

  // Drawn once the stretch presets are known: their switches stand before the chips and would push them.
  const hasCurves = !stretch.waiting && Object.keys(data.drawn).length > 0;

  const detail = selectedMidi === null ? null : noteDetail({ midi: selectedMidi, series: [...Object.values(data.curves), ...data.series.filter((s) => s.variant !== undefined)], followed: tune.active, keyStatuses, analysisResults, a4, state: states[selectedMidi], fittedB: stiffness.fitted[selectedMidi], apart: apart[selectedMidi] ?? null });
  const check = checks.find((c) => c.note === selectedMidi);

  return {
    piano: currentSession,
    a4,
    graph,
    setGraph,
    showRecorded,
    setShowRecorded: (on: boolean) => setSetting('compareRecorded', on),
    recorded,
    /** What is said over the dots of a piano that was clearly low or high. */
    pianoNote: off?.clear ? pianoOffText(off, currentSession?.mine ?? false) : null,
    /** The same in the (i), for a piano only a little low or high. */
    pianoAbout: off && !off.clear ? pianoOffAboutText(off) : null,
    stiffness,
    overtones: tones,
    /** Under Overtones: each key against the ones around it; null while that is off. */
    differences: withNeighbors ? againstNeighbors(tones) : null,
    setWithNeighbors,
    inTune,
    /** What "In tune?" says of the selected note. */
    verdict: detail === null || selectedMidi === null ? null
      : !ready && !check ? { word: 'Not checked', sentence: null, check } : { ...noteVerdict(selectedMidi, check, { passed: detail.field === 'act', estimated: detail.asRecorded.estimated, sentence: detail.sentence }), check },
    /** On the pitch graph the line explains a step of the fit: only while one of its curves is drawn. */
    pitchBreak: data.series.some((s) => s.id === fitMethod) ? stiffness.stringBreak : null,
    status,
    busy,
    onAnalyse: () => { void analyse(offeredIds().map((algorithm) => ({ algorithm, profile: profileFor(algorithm) }))); },
    profiles: showProfilePicker(profiles) ? selectableProfiles(profiles) : [],
    profile,
    setProfile,
    /** Calculates one method, in the stretch chosen for it. */
    calculate: (id: string) => { void analyse([{ algorithm: id, profile: profileFor(id) }]); },
    ...data,
    hasCurves,
    /** Methods with no curve to draw on a piano that has others: listed, each with how it stands. */
    missingIds: hasCurves ? offeredIds().filter((id) => !data.drawn[id]) : [],
    /** Draws or hides a curve. `forward`: the one switched on is also selected, where pointing at it cannot do that. */
    toggle: (id: string, forward: boolean) => {
      const on = !visibleIds.includes(id);
      choose(on ? [...visibleIds, id] : visibleIds.filter((v) => v !== id));
      if (on && forward) setPicked(id);
      else if (!on && picked === id) setPicked(null);
    },
    stateOf: (id: string) => (id === REFERENCE_ID ? { text: null, action: null } : methodState(latest.find((r) => r.algorithm === id))),
    stretch: stretch.methodId && stretch.presets.length > 0 ? {
      methodId: stretch.methodId,
      presets: stretch.presets,
      current: stretch.current,
      evenBass: stretch.evenBass,
      select: (name: string) => { showFit(); void whileRunning(() => stretch.select(name)); },
      setEvenBass: (on: boolean) => { showFit(); void whileRunning(() => stretch.setEvenBass(on)); },
      showingAll: compareStretches && fitOn,
      toggleAll: () => { showFit(); setCompareStretches(!(compareStretches && fitOn)); },
    } : undefined,
    followed: tune.active,
    canTuneTo: (id: string) => id === REFERENCE_ID || tune.methodIds.includes(id),
    tuneTo: tune.pick,
    followedName,
    /** The followed curve as Tune names it on a phone, with its stretch. */
    followedCurve: tune.active === null ? null : followedCurveName(tune.active, stretch),
    forward: pointed ?? picked,
    point: setPointed,
    pick: (id: string | null) => setPicked((now) => (now === id ? null : id)),
    view,
    setView,
    outliers,
    /** A run is in flight: the value axis may grow but not shrink, so the lines do not jump while waiting. */
    holdRange: running || analysing !== null || tuningRuns.some((r) => r.status === 'pending' || r.status === 'running'),
    states,
    selectedMidi,
    setSelectedMidi,
    detail,
  };
}

export type ComparePage = ReturnType<typeof useComparePage>;
