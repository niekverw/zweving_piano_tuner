import { chosen, useSessionStore } from '../stores/session';
import { latestDoneRunsByAlgorithm } from '../methods/runs';
import { getMethod, methods } from '../methods';
import type { Stretch } from './useStretch';
import { ET_ID, REFERENCE_ID, defaultTarget } from './targetChoice';

/**
 * Which curve Tune follows on this piano: the choice kept with the piano, while it can be tuned to; else the
 * default. Tune and Compare both ask here, so Compare marks the curve Tune really uses. `waiting`: the runs are still on
 * their way, so there is no default yet.
 */
export function useTuneChoice(stretch: Pick<Stretch, 'preferred' | 'defaultProfile'>, waiting: boolean) {
  const tuningRuns = useSessionStore((s) => s.tuningRuns);
  const stored = useSessionStore(chosen('tune_to'));
  const chooseTuning = useSessionStore((s) => s.chooseTuning);

  const doneRuns = latestDoneRunsByAlgorithm(tuningRuns, stretch.preferred, stretch.defaultProfile);
  const orderOf = (id: string) => { const i = methods().findIndex((m) => m.id === id); return i < 0 ? methods().length : i; };
  // Methods in the app's own order (the recommended one first), whatever order the runs came back in.
  const methodIds = doneRuns.map((r) => r.algorithm)
    .filter((a) => (getMethod(a)?.offered ?? true) && getMethod(a)?.tune_target !== false)
    .sort((a, b) => orderOf(a) - orderOf(b));
  const held = stored !== null && [ET_ID, ...methodIds, REFERENCE_ID].includes(stored) ? stored : null;
  const active: string | null = held ?? (waiting ? null : defaultTarget(methodIds));

  return { doneRuns, methodIds, active, pick: (id: string) => { void chooseTuning({ tune_to: id }); } };
}
