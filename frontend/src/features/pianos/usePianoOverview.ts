import { notMeasuredNotes } from '../../components/noteState';
import { useMethodCatalogue, useOfferedIds } from '../../methods';
import { trialOf } from '../../stores/trial';
import { useSessionStore } from '../../stores/session';
import type { KeyStatus, NoteMap, Session } from '../../types';
import {
  TRY_LINE, describeActivity, describeProgress, keyCount, pianoNext, progressFromCounts, progressFromStatuses,
} from '../../shared/pianoProgress';
import { firstKeys } from '../../shared/firstKeys';
import { isTuneTarget } from '../../shared/pianoSummary';
import type { PianoCounts } from '../../shared/pianoItems';
import { pianoSteps, tuningProgress } from '../../shared/tuningProgress';

/** A piano made just now is in the list without it: there is nothing to say yet. */
const NOTHING: NonNullable<Session['overview']> = { statuses: {}, no_pitch: [], curves: [], marks: [] };

/** How far the tuning is. `assumed`: no confirmed string layout, so the total is a common one. `marked` counts every mark, also of strings no longer there. */
function tuningCount(piano: Session, stored: NonNullable<Session['overview']>['marks']) {
  const marks = trialOf(piano)?.marks ?? stored;
  const { done, total } = tuningProgress(piano, marks);
  return { tuned: done, total, assumed: pianoSteps(piano).assumed, marked: marks.length };
}

/**
 * What the Pianos page says about one piano, in the field and in a row alike. All of it comes with the list; `fresh` is
 * false until the list has been asked for again, so that what was recorded or tuned since is never shown as it was.
 */
export function usePianoOverview(piano: Session, fresh: boolean) {
  const overview = fresh ? piano.overview ?? NOTHING : null;
  const statuses = overview ? overview.statuses as NoteMap<KeyStatus> : null;
  // Of the pitches only which notes have none: that tells gray keys from red ones.
  const results = Object.fromEntries((overview?.no_pitch ?? []).map((n) => [n, { f0_hz: null }]));
  const offered = useOfferedIds();
  const all = useSessionStore((s) => s.recordAllKeys.includes(piano.id));
  const tuning = overview ? tuningCount(piano, overview.marks) : undefined;
  const progress = statuses ? progressFromStatuses(piano, statuses, results) : progressFromCounts(piano);
  const activity = describeActivity(piano.last_activity_at);
  const by = !piano.mine && piano.username ? `By ${piano.username} · ` : '';
  const make = [piano.piano_make, piano.piano_model].filter(Boolean).join(' ');
  const offeredFailed = useMethodCatalogue((s) => s.status === 'failed');
  const tunable = overview !== null && offered !== null && isTuneTarget(overview.curves, offered);
  // No button before the methods are known, so that none changes its words or place.
  const ready = overview !== null && (offered !== null || offeredFailed);
  const next = ready ? pianoNext(piano, progress, tunable, tuning?.marked, statuses && firstKeys({ piano, statuses, results: null, hasCurve: tunable, all })) : null;
  return {
    statuses,
    notMeasured: statuses ? notMeasuredNotes(statuses, results) : undefined,
    tuning,
    /** For the piano's menu: all there is to delete, also of notes outside its keys. */
    counts: {
      recorded: statuses ? Object.keys(statuses).length : piano.recorded_count ?? null,
      marked: tuning?.marked ?? null,
    } satisfies PianoCounts,
    summary: describeProgress(progress),
    /** Null while the data is on its way. */
    actions: next?.actions ?? null,
    line: next ? next.line : piano.mine ? null : TRY_LINE,
    about: `${by}${make ? `${make} · ` : ''}${keyCount(piano)} keys`,
    activity: activity && `Last recording ${activity}`,
  };
}
