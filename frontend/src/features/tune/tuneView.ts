/**
 * Everything the Tune screen shows, from one call, so that no part of it can disagree with another.
 * guidance.ts keeps the rules; this adds what the step (unison or not) and an estimated
 * target change about them. When a verdict may appear on screen is verdictHold.ts.
 */
import type { Guidance, GuidanceKind } from './guidance';
import { scopeMessage, strobeTurnsPerS } from './meterMath';
import { IN_TUNE_ENTER_CENTS, IN_TUNE_LEAVE_CENTS } from './tuneState';
import { isUnisonStep, type Step } from '../../shared/strings';
import { centsWords } from '../../shared/centsWords';

/**
 * `act`: turn, play or choose. `wait`: do not act on this reading. `inTune`: the pitch is right, which on a unison says
 * nothing about beats.
 */
export type Field = 'act' | 'wait' | 'inTune';
export type Frame = 'none' | 'solid' | 'dashed';
/** `jagged`: a jagged wave. `crossed`: a crossed circle. */
export type VerdictIcon = 'up' | 'down' | 'tick' | 'jagged' | 'crossed';
export type Turn = 'clockwise' | 'anticlockwise';

/** Whether there is something to measure against. */
export type TargetState =
  | { kind: 'ready'; targetHz: number }
  /** The method has no value for this note. */
  | { kind: 'none' }
  /** Not loaded yet. */
  | { kind: 'pending' };

export interface TuneViewInput {
  /** Null while there is no target (useGuidance returns null then). */
  guidance: Guidance | null;
  step: Step;
  target: TargetState;
  /**
   * What the engine's live fit says about its own number: whether it rests on an assumed B, and its margin in cents
   * (null: the fit could not tell). Null or absent: no fit yet.
   */
  fit?: { estimated: boolean; marginCents: number | null } | null;
}

export interface TuneView {
  step: Step;
  field: Field;
  frame: Frame;
  headline: string;
  icon: VerdictIcon | null;
  detail: string | null;
  cents: number | null;
  /** The number is not to be acted on: draw it light. */
  numberWeak: boolean;
  /** Hollow digits, dot and trail. */
  estimated: boolean;
  marginCents: number | null;
  /** What stands beside the number: "± 4", "± unknown", or nothing under 1 cent. */
  marginText: string | null;
  meterCents: number | null;
  partialMarkerCents: number | null;
  marker: 'solid' | 'dashed' | 'none';
  /** Half-width of the in-tune band to fill. */
  bandCents: number;
  meterMessage: string | null;
  /** Which way to turn the pin; clockwise raises. */
  turn: Turn | null;
  /** Turns per second, for the picture only (meterMath.ts); null: it stands still. */
  strobeTurns: number | null;
  switchToMidi: number | null;
}

interface Verdict { field: Field; headline: string; icon: VerdictIcon | null; detail: string | null; turn: Turn | null }
interface Context { g: Guidance; unison: boolean; marginCents: number | null }

/** An estimated target cannot call a direction or "in tune" once its margin reaches the in-tune limit. */
function withinMargin({ g, marginCents }: Context): boolean {
  return marginCents !== null && g.cents !== null && Math.abs(g.cents) - marginCents <= IN_TUNE_ENTER_CENTS;
}

const WITHIN_MARGIN: Verdict = {
  field: 'wait', headline: 'TOO CLOSE TO CALL', icon: 'crossed', turn: null,
  detail: 'This is an estimate, not exact enough to say raise or lower. Check by ear.',
};

const wait = (icon: VerdictIcon) => ({ g }: Context): Verdict =>
  ({ field: 'wait', headline: g.headline, icon, detail: g.detail, turn: null });

const direction = (icon: 'up' | 'down', turn: Turn) => (c: Context): Verdict =>
  withinMargin(c) ? WITHIN_MARGIN : { field: 'act', headline: c.g.headline, icon, detail: c.g.detail, turn };

/** On a unison only the pitch is measured, so the word and its line leave the beats to the ear. */
const inTune = (c: Context): Verdict => {
  if (withinMargin(c)) return WITHIN_MARGIN;
  const { g, unison } = c;
  const found: Verdict = { field: 'inTune', headline: g.headline, icon: 'tick', detail: g.detail, turn: null };
  if (!unison) return found;
  return { ...found, headline: 'PITCH OK', detail: ['The app only measures pitch. Do you still hear beats?', g.detail].filter(Boolean).join(' ') };
};

/** Every guidance kind, so that a new one does not compile until it is mapped. */
const VERDICTS: Record<GuidanceKind, (c: Context) => Verdict> = {
  silent: ({ g }) => ({ field: 'act', headline: g.headline, icon: null, detail: g.detail, turn: null }),
  calibrating: wait('crossed'),
  wrongNote: wait('crossed'),
  unstable: wait('jagged'),
  unconfirmed: wait('jagged'),
  raise: direction('up', 'clockwise'),
  lower: direction('down', 'anticlockwise'),
  inTune,
};

const ESTIMATE_NOTE = 'This is an estimate, based on a typical stiffness. Check by ear.';

const FRAMES: Record<Field, Frame> = { act: 'none', wait: 'dashed', inTune: 'solid' };

function noTarget(step: Step, target: TargetState): TuneView {
  const missing = target.kind === 'none';
  return {
    step, field: 'wait', frame: FRAMES.wait, icon: 'crossed',
    headline: missing ? 'No target' : 'Loading…',
    detail: missing ? 'The chosen curve has no value for this note.' : null,
    cents: null, numberWeak: false, estimated: false, marginCents: null, marginText: null, meterCents: null, partialMarkerCents: null, marker: 'none',
    bandCents: IN_TUNE_ENTER_CENTS, meterMessage: missing ? 'NO TARGET FOR THIS NOTE' : 'NO TARGET YET',
    turn: null, strobeTurns: null, switchToMidi: null,
  };
}

export function tuneView({ guidance: g, step, target, fit = null }: TuneViewInput): TuneView {
  if (g === null || target.kind !== 'ready') return noTarget(step, target);

  // The margin and "estimated" belong to the fit's number: the f0 shown without a fit has neither.
  const own = fit !== null && g.cents !== null && g.cents === g.partialCents ? fit : null;
  const margin = own?.marginCents ?? null;
  const estimated = own?.estimated ?? false;
  // Only an estimate loses its direction to its margin (docs/design/theme.md, "Tune").
  const verdict = VERDICTS[g.kind]({ g, unison: isUnisonStep(step), marginCents: estimated ? margin : null });
  // Without a margin an estimate keeps its direction, and says what it rests on.
  const note = estimated && margin === null;
  return {
    step,
    ...verdict,
    detail: note ? [verdict.detail, ESTIMATE_NOTE].filter(Boolean).join(' ') : verdict.detail,
    frame: FRAMES[verdict.field],
    cents: g.cents,
    numberWeak: g.tone === 'muted',
    estimated,
    marginCents: margin,
    // The same words as for a recording (Record).
    marginText: own ? centsWords({ cents_deviation: g.cents, f0_margin_cents: margin, f0_estimated: estimated })?.margin ?? null : null,
    meterCents: g.meterCents,
    partialMarkerCents: g.partialMarkerCents,
    marker: g.meterCents === null ? 'none' : g.tone === 'muted' ? 'dashed' : 'solid',
    // While the pitch is in, the wider leaving limit is drawn, so the pointer is never outside the band.
    bandCents: g.kind === 'inTune' && verdict.field !== 'wait' ? IN_TUNE_LEAVE_CENTS : IN_TUNE_ENTER_CENTS,
    meterMessage: scopeMessage(g),
    // No turning strobe where the margin took the direction away.
    strobeTurns: verdict.turn === null ? null : strobeTurnsPerS(g, target.targetHz),
    switchToMidi: g.switchToMidi,
  };
}
