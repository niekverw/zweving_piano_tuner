import type { NoteMap, TuningRun } from '../types';

function isNewer(a: TuningRun, b: TuningRun): boolean {
  return a.created_at > b.created_at || (a.created_at === b.created_at && a.id > b.id);
}

/** The profile a run was made with (rows from before profiles were recorded count as the default). */
export const runProfile = (run: TuningRun, defaultProfile = 'default'): string => run.profile ?? defaultProfile;

/**
 * Which profile to prefer for a method, by method id: `{ modelled_b: 'wide' }`. The runs of that method made with
 * that profile are chosen when there are any; otherwise its latest run, whatever the profile. Methods not
 * named here take their latest run. The run list may hold one run per method (older server) or one per
 * method and profile (newer): both work.
 */
export type PreferredProfiles = Readonly<Record<string, string>>;

/** How a run's reason starts when the recordings don't hold a curve yet (engine and worker): nothing broke, and trying again doesn't help. */
export const TOO_FEW = 'Not enough notes yet. ';
export const tooFewNotes = (r: TuningRun) => r.status === 'failed' && !!r.error_message?.startsWith(TOO_FEW);

/** How many notes were recorded after a run was made. `versions`: when each note's recording was last saved. */
export const newerRecordings = (madeAt: string, versions: NoteMap<string>): number => Object.values(versions).filter((v) => v > madeAt).length;

/** The most recent run of each algorithm (of its preferred profile when it has one), whatever its status. */
export function latestRunsByAlgorithm(runs: readonly TuningRun[], preferred: PreferredProfiles = {}, defaultProfile = 'default'): TuningRun[] {
  const byAlg = new Map<string, TuningRun[]>();
  for (const r of runs) byAlg.set(r.algorithm, [...(byAlg.get(r.algorithm) ?? []), r]);
  const out: TuningRun[] = [];
  for (const [alg, list] of byAlg) {
    const want = preferred[alg];
    const match = want ? list.filter((r) => runProfile(r, defaultProfile) === want) : [];
    const pool = match.length > 0 ? match : list;
    out.push(pool.reduce((best, r) => (isNewer(r, best) ? r : best)));
  }
  return out;
}

/** The most recent finished run (with deviations) of each algorithm. A newer failed run does not hide an older good one. */
export function latestDoneRunsByAlgorithm(runs: readonly TuningRun[], preferred: PreferredProfiles = {}, defaultProfile = 'default'): TuningRun[] {
  return latestRunsByAlgorithm(runs.filter((r) => r.status === 'done' && r.deviations_json), preferred, defaultProfile);
}

/**
 * How many methods have a curve and how many are being worked on. Only the offered methods count (the ids
 * come from the registry): the header, the piano cards and the Compare page must agree.
 */
export function curveCounts(runs: readonly TuningRun[], offered: readonly string[]): { done: number; running: number } {
  const counted = runs.filter((r) => offered.includes(r.algorithm));
  return {
    done: latestDoneRunsByAlgorithm(counted).length,
    running: latestRunsByAlgorithm(counted).filter((r) => r.status === 'pending' || r.status === 'running').length,
  };
}

/** The most recent finished run of one method made with one profile, or undefined. */
export function doneRunFor(runs: readonly TuningRun[], algorithm: string, profile: string, defaultProfile = 'default'): TuningRun | undefined {
  return latestDoneRunsByAlgorithm(runs.filter((r) => r.algorithm === algorithm && runProfile(r, defaultProfile) === profile))[0];
}
