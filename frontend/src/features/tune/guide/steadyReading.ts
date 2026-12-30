/**
 * The reading "Mark tuned" saves: the last one guidance stood behind (raise, lower or in tune), taken
 * unthrottled. It is kept through silence and dropped when what it describes changes, or when the pitch
 * is moving (the pin has probably turned). Without one nothing is saved; a value is never made up.
 */
import type { Guidance, GuidanceKind } from '../guidance';
import type { Step } from '../../../shared/strings';
import { signedCents } from '../../../utils/cents';

interface SteadyReading {
  /** Signed cents from the target. */
  cents: number;
  /** No stored partials confirmed it. */
  oneEstimate: boolean;
}

export interface SteadyInput {
  step: Step;
  targetHz: number | null;
  /** The input being listened to (device id). */
  mic: string;
  /** The sound is a recording being played back: it says nothing about the string now. */
  playback: boolean;
  guidance: Guidance | null;
}

export interface SteadyState {
  reading: SteadyReading | null;
  /** The reading is what is heard at this moment. */
  now: boolean;
  midi: number;
  string: Step['string'];
  targetHz: number | null;
  mic: string;
  /**
   * False after a change of note, string or microphone, or a playback, until guidance is silent: what is
   * still sounding may be the previous string (guidance.ts forgets only on a note change, and the
   * partials estimate looks 2 s back).
   */
  listening: boolean;
}

const QUIET: Record<GuidanceKind, boolean> = {
  silent: true, calibrating: true,
  wrongNote: false, unstable: false, unconfirmed: false, raise: false, lower: false, inTune: false,
};
const STEADY: Record<GuidanceKind, boolean> = {
  raise: true, lower: true, inTune: true,
  silent: false, calibrating: false, wrongNote: false, unstable: false, unconfirmed: false,
};

export function updateSteadyReading(prev: SteadyState | null, input: SteadyInput): SteadyState {
  const { step, targetHz, mic, playback, guidance: g } = input;
  const moved = prev !== null && (prev.midi !== step.midi || prev.string !== step.string || prev.mic !== mic);
  const retargeted = prev !== null && prev.targetHz !== targetHz;
  let reading = moved || retargeted ? null : prev?.reading ?? null;
  let now = false;
  // A playback neither adds nor removes a reading; afterwards it may still be what guidance describes.
  const quiet = !playback && g !== null && QUIET[g.kind];
  const listening = !playback && (quiet || (!moved && (prev?.listening ?? true)));

  if (!playback && g?.reason === 'moving') reading = null;
  else if (listening && targetHz !== null && g !== null && STEADY[g.kind] && g.cents !== null && Number.isFinite(g.cents)) {
    reading = { cents: g.cents, oneEstimate: g.estimates === 'f0-only' };
    now = true;
  }
  return { reading, now, midi: step.midi, string: step.string, targetHz, mic, listening };
}

/** What to store for a marked string. Null cents means "marked without a reading". */
export interface StringMark { cents: number | null; oneEstimate: boolean | null }

/**
 * What "Mark tuned" stores: the steady reading, or no value when there is none. Going on automatically asks for a
 * reading first.
 */
export function markFor(state: SteadyState | null): StringMark {
  return state?.reading ? { ...state.reading } : { cents: null, oneEstimate: null };
}

/** The large number on screen: `weak` when it is not to be acted on, `frozen` while the screen keeps what it had. */
export interface ShownNumber { weak: boolean; frozen: boolean }

/**
 * What "Mark tuned" would save, where the large number does not say it: another value, or none. Null when that number
 * is the value, and when there is neither a number nor a reading.
 */
export function readingLine(state: SteadyState | null, number: ShownNumber | null): string | null {
  if (!state?.reading) return number && !number.weak ? 'No steady reading yet' : null;
  if (number && (state.now || number.frozen)) return null;
  return `Last steady reading ${signedCents(state.reading.cents)} ¢${state.reading.oneEstimate ? ', estimated' : ''}`;
}
