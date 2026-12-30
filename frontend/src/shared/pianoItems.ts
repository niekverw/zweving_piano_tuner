import type { MenuItem } from '../components/Menu';
import { usePianoDialog } from '../stores/pianoDialog';
import { useSessionStore } from '../stores/session';
import type { Session } from '../types';

/** How much there is to unmark or delete; null when not known. */
export interface PianoCounts { recorded: number | null; marked: number | null }

/**
 * All that can be done with a piano itself, the same list on every page. On somebody else's only what saves nothing.
 * What there is nothing of is left out. What deletes stands apart, at the end.
 */
export function pianoItems(piano: Session, { recorded, marked }: PianoCounts): MenuItem[] {
  const { show } = usePianoDialog.getState();
  const own = piano.mine;
  const deletes: MenuItem[] = !own ? [] : [
    ...(recorded !== 0 ? [{ label: 'Delete all recordings…', onSelect: () => show({ kind: 'deleteRecordings', piano, recorded }) }] : []),
    { label: 'Delete piano…', onSelect: () => show({ kind: 'delete', piano, recorded, marked }) },
  ];
  return [
    // Edit piano has the strings per note too; somebody else's can only try them.
    own ? { label: 'Edit piano', onSelect: () => show({ kind: 'edit', piano }) }
      : { label: 'Strings per note', onSelect: () => show({ kind: 'strings', piano }) },
    { label: 'Download data (JSON)', onSelect: () => { void useSessionStore.getState().downloadPiano(piano); } },
    ...(marked ? [{ label: 'Unmark all strings…', onSelect: () => show({ kind: 'unmark', piano, marked }) }] : []),
    ...deletes.map((item, i) => ({ ...item, apart: i === 0 })),
  ];
}
