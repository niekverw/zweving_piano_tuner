/**
 * When a verdict may be on screen (docs/design/theme.md, "Tune"). The verdict is the word with its
 * explanation and button, the icon, the frame, the pin arrow, the filled band and the field colour. It is
 * withdrawn at once, a new one appears after it has been the same for VERDICT_HOLD_MS, and the colour
 * changes at most once per VERDICT_DWELL_MS. The number and the pointer stay live.
 *
 * Feed it every new TuneView, and also on a timer: a held verdict appears only when it is called.
 */
import { IN_TUNE_ENTER_CENTS } from './tuneState';
import type { Field, TuneView } from './tuneView';

export const VERDICT_HOLD_MS = 500;
export const VERDICT_DWELL_MS = 1000;
/** The word while no verdict may be shown. Not to be announced to screen readers. */
export const PENDING_WORD = '…';

export interface HeldView extends TuneView { pending: boolean }

export interface VerdictHold {
  /** What to draw. */
  view: HeldView;
  /** The latest verdict asked for, and since when it has been the same. */
  key: string;
  since: number;
  /** The field colour on screen and when it last changed. */
  field: Field;
  fieldSince: number;
}

function verdictKey(v: TuneView): string {
  return JSON.stringify([v.step.midi, v.step.string, v.field, v.headline, v.icon, v.turn]);
}

const shown = (view: TuneView): HeldView => ({ ...view, pending: false });
const withdrawn = (view: TuneView, field: Field): HeldView => ({
  ...view, field, pending: true, frame: 'none', headline: PENDING_WORD, icon: null, detail: null, turn: null,
  switchToMidi: null, bandCents: IN_TUNE_ENTER_CENTS,
});

export function holdVerdict(prev: VerdictHold | null, view: TuneView, nowMs: number): VerdictHold {
  const key = verdictKey(view);
  if (prev === null) {
    // Nothing on screen yet: a state with nothing to act on may show at once, an instruction waits.
    const atOnce = view.turn === null && view.field !== 'inTune';
    const field = atOnce ? view.field : 'wait';
    return { view: atOnce ? shown(view) : withdrawn(view, field), key, since: nowMs, field, fieldSince: -Infinity };
  }
  const since = prev.key === key ? prev.since : nowMs;
  const next = { key, since, field: prev.field, fieldSince: prev.fieldSince };
  if (prev.key === key && !prev.view.pending) return { ...next, view: shown(view) };

  const sameColour = view.field === prev.field;
  if (nowMs - since < VERDICT_HOLD_MS || (!sameColour && nowMs - prev.fieldSince < VERDICT_DWELL_MS)) {
    return { ...next, view: withdrawn(view, prev.field) };
  }
  return { ...next, view: shown(view), field: view.field, fieldSince: sameColour ? prev.fieldSince : nowMs };
}
