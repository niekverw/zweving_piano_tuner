/**
 * The one place that decides what the Tuning screen tells the user to do.
 *
 * Every number, label and meter on the screen is drawn from the Guidance returned here, so they
 *   cannot disagree. The readout is the partials estimate (see tuneState.ts for the evidence); f0 is
 *   only a gross check. A "raise" or "lower" instruction is only produced when all of these hold:
 *   - a live pitch was heard recently and with enough confidence,
 *   - the detected note is the selected note (within WRONG_NOTE_CENTS of its target),
 *   - what sounds shows the selected note's own partials, not those of the note an octave above or below,
 *   - the measured partials are those of one string and most of what sounds (MIN_OWN_SHARE), and no farther from the
 *     target than WRONG_NOTE_CENTS,
 *   - the number is steady (SD over the last UNSTEADY_WINDOW_MS under UNSTEADY_SD_CENTS); an unsteady
 *     reading still shows its number, dimmed, with the label UNSTEADY instead of a direction,
 *   - the reading has been valid and steady for STABLE_MIN_MS.
 * In every other state the screen shows what was heard and why there is no instruction.
 *
 * Why one estimate may still give direction: with no stored partials there is nothing to
 * cross-check against, and a plain f0 meter is how every ordinary tuner works. The wrong-note
 * check and the stability check still apply, and the instruction is withheld beyond
 * SINGLE_ESTIMATE_MAX_CENTS where a neighbour-note or octave mix-up cannot be ruled out. The
 * guidance is marked `estimates: 'f0-only'` so the screen says "less sure". When stored
 * partials exist but are not found in the live sound there is no instruction at all (state
 * `unconfirmed`): that is the situation the cross-check exists for.
 */
import { centsBetween, signedCents } from '../../utils/cents';
import { midiToNoteName, freqToMidi } from '../../utils/midi';
import {
  nextInTune,
  STABLE_MIN_MS, UNSTEADY_SD_CENTS, UNSTEADY_WINDOW_MS, UNSTEADY_MIN_SAMPLES, WRONG_NOTE_CENTS,
  SINGLE_ESTIMATE_MAX_CENTS, MIN_OWN_SHARE, PARTIALS_AGREE_CENTS,
  DROPOUT_HOLD_MS, STALE_READING_MS, NEIGHBOUR_HINT_MAX_CENTS,
} from './tuneState';

export type GuidanceKind =
  | 'silent'
  | 'calibrating'
  | 'wrongNote'
  | 'unstable'
  | 'unconfirmed'
  | 'raise'
  | 'lower'
  | 'inTune';

/** How the screen colours a guidance: direction is neutral, warning is amber, muted is grey. */
type GuidanceTone = 'none' | 'muted' | 'direction' | 'inTune' | 'warning';

export type UnsureReason =
  | 'lowConfidence'    // signal too weak or too noisy
  | 'settling'         // valid for less than STABLE_MIN_MS
  | 'moving'           // the reading's SD over the last UNSTEADY_WINDOW_MS is above UNSTEADY_SD_CENTS
  | 'noPartials'       // stored partials exist but none were found in the live sound
  | 'otherStrings'     // much of the sound is not of the measured string
  | 'octave'           // what sounds is the note an octave above or below
  | 'tooFar';          // too far from the target to be sure: beyond the note's own range, or one estimate only

export interface Guidance {
  kind: GuidanceKind;
  tone: GuidanceTone;
  /** Short big label, e.g. "RAISE", "Play C4", "UNSTEADY". */
  headline: string;
  /** Arrow shown with the label; only ever set for raise, lower and in tune. */
  arrow: '↑' | '↓' | '✓' | null;
  /** Second line explaining the state; null when nothing more is needed. */
  detail: string | null;
  /** The number for the big display (signed cents from the target), or null for no number. */
  cents: number | null;
  /** Where the meters draw their marker: `cents` or, for muted states, the f0 reading; null for none. */
  meterCents: number | null;
  /** The partial estimate the meters may draw as a second marker. */
  partialMarkerCents: number | null;
  /** Both estimates, filled in whenever they exist (information only). */
  f0Cents: number | null;
  partialCents: number | null;
  estimates: 'both' | 'f0-only' | 'none';
  /** Another note than the selected one that is sounding (wrong-note state only). Null when the selected note is heard far off. */
  heardMidi: number | null;
  /** Offer a "Switch to X" button for this MIDI note (wrong-note state only). */
  switchToMidi: number | null;
  reason: UnsureReason | null;
}

/**
 * True when the meter is in a state in which its numbers mean something: a note is sounding and the signal is
 * strong enough. Not while calibrating, silent (no note, or it has stopped) or too weak. The big number and
 * the readouts all use this one rule.
 */
export function hasValidReading(g: Pick<Guidance, 'kind' | 'reason'> | null): boolean {
  return g !== null && g.kind !== 'silent' && g.kind !== 'calibrating' && g.reason !== 'lowConfidence';
}

export interface GuidanceInput {
  nowMs: number;
  micOn: boolean;
  calibrating: boolean;
  selectedMidi: number;
  targetHz: number;
  /** The pitch of the piano (A4, Hz): which note is heard goes by it. */
  a4: number;
  /** Raw detector output. */
  f0Hz: number | null;
  /** performance.now() time of the detector reading. */
  readingMs: number;
  confidence: number;
  confidenceThreshold: number;
  /** Smoothed f0 error from the target in cents (null with no f0). */
  f0Cents: number | null;
  /** Partial-based error from the target in cents, null when no partials were found live. */
  partialCents: number | null;
  /** The share of the loudest peaks that `partialCents` is about (LiveFit.ownShare), null without a fit. */
  ownShare: number | null;
  /** The note an octave away that sounds instead (LiveFit.octaveHeard), null when none or without a fit. */
  octaveHeard?: 'above' | 'below' | null;
  /** Stored partials exist for this note, so a partial estimate is expected. */
  partialsExpected: boolean;
}

interface Sample { t: number; cents: number }

function sd(values: number[]): number {
  const m = values.reduce((a, b) => a + b, 0) / values.length;
  return Math.sqrt(values.reduce((a, b) => a + (b - m) * (b - m), 0) / values.length);
}

export interface GuidanceMemory {
  /** Start of the current run of valid readings, null when not in a valid run. */
  validSince: number | null;
  samples: Sample[];
  inTune: boolean;
  /** Time of the last frame that had a usable pitch. */
  lastSignalMs: number | null;
  last: Guidance | null;
  /** Instruction was showing on the previous call (selects the looser spread limit). */
  instructing: boolean;
  /** The selected note when memory was written; a note change clears everything. */
  midi: number | null;
}

export function initialGuidanceMemory(): GuidanceMemory {
  return { validSince: null, samples: [], inTune: false, lastSignalMs: null, last: null, instructing: false, midi: null };
}

const fmt = (c: number) => `${signedCents(c)} ¢`;

function base(over: Partial<Guidance>): Guidance {
  return {
    kind: 'silent', tone: 'none', headline: '', arrow: null, detail: null, cents: null,
    meterCents: null, partialMarkerCents: null, f0Cents: null, partialCents: null,
    estimates: 'none', heardMidi: null, switchToMidi: null, reason: null, ...over,
  };
}

function resetRun(mem: GuidanceMemory): void {
  mem.validSince = null;
  mem.samples = [];
  mem.inTune = false;
  mem.instructing = false;
}

/** Octave distance (a nonzero whole number of octaves, within 50 cents) between a frequency and the target, else null. */
function octaveOffset(f0Hz: number, targetHz: number): number | null {
  const oct = Math.log2(f0Hz / targetHz);
  const k = Math.round(oct);
  if (k === 0) return null;
  return Math.abs(1200 * (oct - k)) < 50 ? k : null;
}

/**
 * Pure transition function. `mem` is updated in place (it is the caller's per-screen state);
 * the result depends only on `mem` and `input`. Calling it twice with the same input gives the same Guidance.
 */
export function computeGuidance(mem: GuidanceMemory, input: GuidanceInput): Guidance {
  const sel = midiToNoteName(input.selectedMidi);
  if (mem.midi !== input.selectedMidi) {
    mem.midi = input.selectedMidi;
    resetRun(mem);
    mem.lastSignalMs = null;
    mem.last = null;
  }

  const done = (g: Guidance): Guidance => { mem.last = g; return g; };

  if (!input.micOn) {
    resetRun(mem);
    return done(base({ kind: 'silent', headline: 'Start the mic', detail: `Then play ${sel}.` }));
  }
  if (input.calibrating) {
    resetRun(mem);
    return done(base({ kind: 'calibrating', headline: 'Calibrating…', detail: 'Keep the room quiet for a moment.' }));
  }

  const f0Fresh = input.f0Hz !== null && input.f0Cents !== null && input.nowMs - input.readingMs <= STALE_READING_MS;
  // A valid partials estimate keeps the readout alive even when raw f0 has no reading (weak bass fundamental).
  if (!f0Fresh && input.partialCents === null) {
    // A short gap (between detector frames, or the pluck transient) keeps the last guidance.
    if (mem.last && mem.last.kind !== 'silent' && mem.lastSignalMs !== null && input.nowMs - mem.lastSignalMs <= DROPOUT_HOLD_MS) {
      return mem.last;
    }
    resetRun(mem);
    mem.lastSignalMs = null;
    return done(base({ kind: 'silent', headline: `Play ${sel}` }));
  }
  mem.lastSignalMs = input.nowMs;

  const f0Hz = f0Fresh ? (input.f0Hz as number) : null;
  const f0Cents = f0Fresh ? (input.f0Cents as number) : null;
  const partialCents = input.partialCents;
  const common = { f0Cents, partialCents };

  // Weak signal: no claims about the note at all.
  if (f0Fresh && input.confidence < input.confidenceThreshold) {
    resetRun(mem);
    return done(base({
      ...common, kind: 'unstable', tone: 'muted', reason: 'lowConfidence',
      // A valid partials estimate still shows its number (dim); only the direction is withheld.
      cents: partialCents, meterCents: partialCents, partialMarkerCents: partialCents,
      headline: 'Signal too weak', detail: `Play ${sel} louder or move the mic closer.`,
      estimates: partialCents === null ? 'f0-only' : 'both',
    }));
  }

  // Wrong note. Never an arrow or an instruction: if this is a badly flat string of the selected
  // note it is nearer the neighbour, and an arrow would be a guess.
  // Raw f0 is used for note identity only (see tuneState.ts); its cents are not compared with the partials.
  const f0FromTarget = f0Hz !== null ? centsBetween(f0Hz, input.targetHz) : 0;
  // Near the target it is the selected note, even when the target itself lies nearer the key below (stiff bass strings).
  const detectedMidi = f0Hz === null || Math.abs(f0FromTarget) <= WRONG_NOTE_CENTS ? input.selectedMidi : freqToMidi(f0Hz, input.a4);
  const sameNoteFar = detectedMidi === input.selectedMidi && Math.abs(f0FromTarget) > WRONG_NOTE_CENTS;
  if (f0Hz !== null && (detectedMidi !== input.selectedMidi || sameNoteFar)) {
    resetRun(mem);
    const det = midiToNoteName(detectedMidi);
    const octave = octaveOffset(f0Hz, input.targetHz);
    const err = centsBetween(f0Hz, input.targetHz);
    const lines: string[] = [];
    const off = `${Math.abs(err).toFixed(0)} ¢ too ${err < 0 ? 'low' : 'high'}`;
    const neighbour = Math.abs(detectedMidi - input.selectedMidi) === 1 && Math.abs(err) <= NEIGHBOUR_HINT_MAX_CENTS;
    // Both estimates measure from the selected note's target, so they can be compared directly. Words only.
    const agree = partialCents !== null && Math.abs(err - partialCents) <= PARTIALS_AGREE_CENTS;
    if (agree) {
      lines.push(sameNoteFar
        ? `Pitch and partials are both ${off}. Check the note and string.`
        : `Either ${sel} is ${off}, or ${det} is sounding. Check the key.`);
    } else {
      if (sameNoteFar) {
        lines.push(`The pitch is ${Math.abs(err).toFixed(0)} ¢ ${err < 0 ? 'below' : 'above'} the ${sel} target. Check the note and string.`);
      } else if (octave !== null) {
        lines.push(`That’s ${Math.abs(octave) === 1 ? 'an octave' : `${Math.abs(octave)} octaves`} ${octave > 0 ? 'above' : 'below'} ${sel}.${octave > 0 ? ' It may be a higher partial or a wrong reading.' : ''}`);
      } else if (neighbour) {
        lines.push(`If this is the ${sel} string, it may be about ${off}. Check the key.`);
      } else {
        lines.push(`Choose ${det} to tune it, or play ${sel}.`);
      }
      if (partialCents !== null) lines.push(`But the partials say ${fmt(partialCents)}.`);
    }
    const heardMidi = sameNoteFar ? null : detectedMidi;
    return done(base({
      ...common, kind: 'wrongNote', tone: 'warning', headline: sameNoteFar ? `Far from ${sel}` : `Hearing ${det}, not ${sel}`,
      detail: lines.join(' '), heardMidi, switchToMidi: heardMidi, estimates: partialCents === null ? 'f0-only' : 'both',
    }));
  }

  // Only the note an octave away sounds: its partials fit the selected note's series, so the number would look right.
  if (partialCents !== null && input.octaveHeard) {
    resetRun(mem);
    return done(base({
      ...common, kind: 'unconfirmed', tone: 'muted', reason: 'octave', estimates: 'both',
      headline: 'Not confirmed', detail: `This sounds like the note an octave ${input.octaveHeard} ${sel}, so the app can’t say which way to turn. Check the key.`,
    }));
  }

  // Partials expected but not found: nothing to cross-check against.
  if (partialCents === null && input.partialsExpected) {
    resetRun(mem);
    return done(base({
      ...common, kind: 'unconfirmed', tone: 'muted', reason: 'noPartials', cents: f0Cents, meterCents: f0Cents,
      headline: 'Not confirmed', detail: 'The app can’t say yet which way to turn. Let the note ring. It may be far off.',
      estimates: 'f0-only',
    }));
  }
  // Other strings ring along: the measured series may be a mix of theirs, so not even its number is shown.
  if (partialCents !== null && input.ownShare !== null && input.ownShare < MIN_OWN_SHARE) {
    resetRun(mem);
    return done(base({
      ...common, kind: 'unconfirmed', tone: 'muted', reason: 'otherStrings', estimates: 'both',
      headline: 'Not confirmed', detail: `Other strings may be ringing, so the app can’t say which way to turn. Mute them and play ${sel} again.`,
    }));
  }
  if (partialCents !== null && Math.abs(partialCents) > WRONG_NOTE_CENTS) {
    resetRun(mem);
    return done(base({
      ...common, kind: 'unconfirmed', tone: 'muted', reason: 'tooFar', cents: partialCents, meterCents: partialCents, partialMarkerCents: partialCents,
      headline: 'Not confirmed', detail: `It’s ${Math.abs(partialCents).toFixed(0)} ¢ off, too far to say which way to turn. Check the key, or tune closer by ear.`,
      estimates: 'both',
    }));
  }
  const estimates: Guidance['estimates'] = partialCents === null ? 'f0-only' : 'both';
  if (estimates === 'f0-only' && Math.abs(f0Cents as number) > SINGLE_ESTIMATE_MAX_CENTS) {
    resetRun(mem);
    return done(base({
      ...common, kind: 'unconfirmed', tone: 'muted', reason: 'tooFar', cents: f0Cents, meterCents: f0Cents,
      headline: 'Not confirmed', detail: `It’s about ${Math.abs(f0Cents as number).toFixed(0)} ¢ off, too far to say which way to turn. Tune closer by ear.`,
      estimates,
    }));
  }

  // The number shown is the partials estimate; f0 only when no partials were stored (see tuneState.ts).
  const cents = (partialCents !== null ? partialCents : f0Cents) as number;

  // Steadiness: the SD of the number over the last UNSTEADY_WINDOW_MS (a time window, so the verdict
  // does not depend on how often this runs) must stay under UNSTEADY_SD_CENTS, and then hold for
  // STABLE_MIN_MS. An unsteady reading keeps its number; only the direction is withheld.
  if (mem.validSince === null) mem.validSince = input.nowMs;
  mem.samples.push({ t: input.nowMs, cents });
  mem.samples = mem.samples.filter((s) => input.nowMs - s.t <= UNSTEADY_WINDOW_MS);

  const unsure = (reason: UnsureReason, headline: string, detail: string): Guidance => {
    mem.instructing = false;
    mem.inTune = false;
    return done(base({
      ...common, kind: 'unstable', tone: 'muted', reason, cents, meterCents: cents, headline, detail,
      partialMarkerCents: partialCents, estimates,
    }));
  };
  if (mem.samples.length >= UNSTEADY_MIN_SAMPLES && sd(mem.samples.map((x) => x.cents)) > UNSTEADY_SD_CENTS) {
    mem.validSince = input.nowMs;
    return unsure('moving', 'UNSTEADY', `The pitch moves more than ${UNSTEADY_SD_CENTS} ¢. Let it ring or play again.`);
  }
  if (input.nowMs - mem.validSince < STABLE_MIN_MS) {
    return unsure('settling', 'Listening…', 'Hold the note steady.');
  }

  // Instruction. The shown value is the worst of the two estimates, so in tune means both are inside the window.
  mem.instructing = true;
  mem.inTune = nextInTune(mem.inTune, cents);
  const tail = estimates === 'f0-only' ? 'This is less sure: the note has no good recording.' : null;
  const instr = { ...common, cents, meterCents: cents, partialMarkerCents: partialCents, estimates, detail: tail };
  if (mem.inTune) return done(base({ ...instr, kind: 'inTune', tone: 'inTune', headline: 'IN TUNE', arrow: '✓' }));
  if (cents < 0) return done(base({ ...instr, kind: 'raise', tone: 'direction', headline: 'RAISE', arrow: '↑' }));
  return done(base({ ...instr, kind: 'lower', tone: 'direction', headline: 'LOWER', arrow: '↓' }));
}
