import { recommendedId, useOfferedIds } from '../methods';
import { latestRunsByAlgorithm, newerRecordings, tooFewNotes } from '../methods/runs';
import { useSessionStore } from '../stores/session';
import { firstKeys, type FirstKeys } from './firstKeys';
import { hasTuneTarget } from './pianoSummary';

export interface FirstKeysChoice {
  /** The keys to record first on the open piano; null when there are none, and until everything about it is known. */
  first: FirstKeys | null;
  /** The marked keys, also while somebody records all keys instead; null once none would be marked any more. */
  marked: FirstKeys | null;
}

export function useFirstKeys(): FirstKeysChoice {
  const piano = useSessionStore((s) => s.currentSession);
  const statuses = useSessionStore((s) => s.keyStatuses);
  const results = useSessionStore((s) => s.analysisResults);
  const loaded = useSessionStore((s) => s.analysisResultsLoaded && s.tuningRunsLoaded);
  const versions = useSessionStore((s) => s.recordingVersions);
  const runs = useSessionStore((s) => s.tuningRuns);
  const offered = useOfferedIds();
  const all = useSessionStore((s) => piano !== null && s.recordAllKeys.includes(piano.id));
  if (!piano || !loaded || offered === null) return { first: null, marked: null };
  const last = latestRunsByAlgorithm(runs).find((r) => r.algorithm === recommendedId());
  const refused = !!last && tooFewNotes(last) && newerRecordings(last.created_at, versions) === 0;
  const input = { piano, statuses, results, hasCurve: hasTuneTarget(runs, offered), refused };
  const marked = firstKeys(input);
  return { first: all ? firstKeys({ ...input, all }) : marked, marked: marked?.left.length ? marked : null };
}
