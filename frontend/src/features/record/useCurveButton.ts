import { useEffect, useState } from 'react';
import { useNavigate } from 'react-router';
import { newerRecordings, runProfile, tooFewNotes } from '../../methods/runs';
import { recommendedId } from '../../methods';
import { useSessionStore } from '../../stores/session';
import type { FirstKeys } from '../../shared/firstKeys';
import { useStretch } from '../../shared/useStretch';
import { useTuneChoice } from '../../shared/useTuneChoice';

export interface CurveButton {
  label: string;
  /** Null while it is being calculated. */
  press: (() => void) | null;
  /** The next thing to do, not one of several. */
  main: boolean;
}

/**
 * The button that calculates the curve of your own piano: the first one once the marked keys are recorded, after which it
 * goes to Tune, and a new one after newer recordings. That is never done by itself: the targets would move while you tune.
 * Null when there is nothing to calculate.
 */
export function useCurveButton(first: FirstKeys | null): CurveButton | null {
  const piano = useSessionStore((s) => s.currentSession);
  const runs = useSessionStore((s) => s.tuningRuns);
  const loaded = useSessionStore((s) => s.tuningRunsLoaded && s.analysisResultsLoaded);
  const versions = useSessionStore((s) => s.recordingVersions);
  const measuring = useSessionStore((s) => Object.values(s.keyStatuses).some((status) => status !== 'done' && status !== 'suspect'));
  const analysing = useSessionStore((s) => s.analysing !== null);
  const analyse = useSessionStore((s) => s.analyse);
  const reportPianoError = useSessionStore((s) => s.reportPianoError);
  const leaveNoteToGuide = useSessionStore((s) => s.leaveNoteToGuide);
  const stretch = useStretch();
  const { active, methodIds, doneRuns } = useTuneChoice(stretch, !loaded);
  const navigate = useNavigate();
  // The one pressed, until its answer is in. `known`: the runs there were; null until the last notes are measured, as the curve would miss them.
  const [pressed, setPressed] = useState<{ pianoId: number; algorithm: string; profile: string; known: ReadonlySet<number> | null; toTune: boolean } | null>(null);

  const answer = pressed?.known && runs.find((r) => !pressed.known!.has(r.id) && r.algorithm === pressed.algorithm && runProfile(r, stretch.defaultProfile) === pressed.profile && (r.status === 'done' || r.status === 'failed'));
  useEffect(() => {
    if (!pressed || !piano) return;
    if (pressed.pianoId !== piano.id) { setPressed(null); return; }
    if (!pressed.known) {
      if (measuring) return;
      setPressed({ ...pressed, known: new Set(runs.map((r) => r.id)) });
      void analyse([{ algorithm: pressed.algorithm, profile: pressed.profile === stretch.defaultProfile ? undefined : pressed.profile }]);
      return;
    }
    // The request itself failed (the app says so).
    if (!answer && !analysing && !runs.some((r) => r.status === 'pending' || r.status === 'running')) { setPressed(null); return; }
    if (!answer) return;
    setPressed(null);
    if (answer.status === 'failed') {
      // Too few usable notes isn't a failure: another key is marked then, and the page goes there.
      if (pressed.toTune && tooFewNotes(answer)) leaveNoteToGuide();
      else reportPianoError(piano.id, `The curve couldn’t be calculated. ${answer.error_message ?? ''}`.trim());
    } else if (pressed.toTune) {
      leaveNoteToGuide();
      void navigate(`/pianos/${piano.id}/tune`);
    }
  }, [pressed, answer, analysing, measuring, runs, piano, stretch.defaultProfile, analyse, reportPianoError, leaveNoteToGuide, navigate]);

  if (!piano?.mine || !loaded) return null;
  if (pressed) return { label: 'Calculating…', press: null, main: pressed.toTune };
  const calculate = (algorithm: string, toTune: boolean) => () => {
    const profile = algorithm === stretch.methodId ? stretch.current : stretch.defaultProfile;
    setPressed({ pianoId: piano.id, algorithm, profile, known: null, toTune });
  };
  const method = recommendedId();
  if (first?.ready && method) return { label: 'Go to Tune', press: calculate(method, true), main: true };
  const followed = active !== null && methodIds.includes(active) ? doneRuns.find((r) => r.algorithm === active) : undefined;
  const isNew = followed && (followed.out_of_date === true || newerRecordings(followed.created_at, versions) > 0);
  return isNew && !measuring ? { label: 'Update curve', press: calculate(followed.algorithm, false), main: false } : null;
}
