import { useState } from 'react';
import { useSessionStore } from '../../stores/session';
import { midiToEtFreq } from '../../utils/midi';
import { centsToHz } from '../../utils/cents';
import { useStretch } from '../../shared/useStretch';
import { targetFor } from '../../shared/targetChoice';
import { isCalculated } from '../../shared/runNotes';
import { useTuneChoice } from '../../shared/useTuneChoice';
import { RAILSBACK_REFERENCE_DEVIATIONS } from '../../shared/railsbackReference';
import { usePianoA4 } from '../../shared/pianoPitch';

/**
 * What the meter measures against: a method with a run, the generic curve, or plain equal temperament. While
 * the runs of the piano are still on their way there is no default (and so no target): measuring against equal
 * temperament without saying so would be wrong. A pick made by the person always holds (useTuneChoice).
 */
export function useTuneTarget(midi: number | null) {
  const sessionId = useSessionStore((s) => s.currentSession?.id ?? null);
  const loaded = useSessionStore((s) => s.tuningRunsLoaded);
  const failure = useSessionStore((s) => s.failure);
  const stretch = useStretch();
  const a4 = usePianoA4();

  // The store has one failure for all loaders: a failure while the runs are still missing counts as theirs.
  // Remembered for this piano, so that dismissing the message does not leave "Loading" on screen for ever.
  const [failedFor, setFailedFor] = useState<number | null>(null);
  if (!loaded && failure !== null && failedFor !== sessionId) setFailedFor(sessionId);
  const failed = !loaded && (failure !== null || (sessionId !== null && failedFor === sessionId));
  const loading = !loaded && !failed;

  const { doneRuns, methodIds, active, pick } = useTuneChoice(stretch, loading);
  const run = doneRuns.find((r) => r.algorithm === active);
  const profile = run?.profile ?? null;
  const account = midi !== null ? run?.notes?.[midi] : undefined;

  const deviationsOf = (id: string) => doneRuns.find((r) => r.algorithm === id)?.deviations_json;
  const targetOf = (choice: string, midi: number) => targetFor(choice, midi, deviationsOf, RAILSBACK_REFERENCE_DEVIATIONS);

  const target = midi !== null && active !== null ? targetOf(active, midi) : null;
  const cents = target?.kind === 'ok' ? target.cents : null;
  // No target for this note under this method: no meter (and no silent fall-back to ET).
  const targetHz = midi !== null && cents !== null ? centsToHz(midiToEtFreq(midi, a4), cents) : null;

  return {
    /** The pitch of the piano: every cents value here counts from equal temperament at it. */
    a4,
    active,
    /** The profile of the run the target comes from; null for the default and for targets without a run. */
    profile,
    pick,
    methodIds,
    loading,
    failed,
    stretch,
    cents,
    targetHz,
    /** The target was made with this very note's recording, which is doubtful (a method that uses every note). */
    fromDoubtful: !!account?.doubtful && account.status === 'used',
    /** This note has no recording: its target comes from the piano's other notes. */
    calculated: isCalculated(account),
    noTarget: target?.kind === 'none',
    /** Cents from ET of any note's target in the selected tuning ; null when it has none. */
    targetCentsOf: (midi: number): number | null => {
      const t = active === null ? null : targetOf(active, midi);
      return t?.kind === 'ok' ? t.cents : null;
    },
  };
}

export type TuneTarget = ReturnType<typeof useTuneTarget>;
