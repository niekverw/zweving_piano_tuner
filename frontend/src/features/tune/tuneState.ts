/**
 * The single definition of "in tune" for every widget (big number, bar, scope,
 * strobe, peak meter). Change a threshold here and everything follows.
 */
/** Enter the IN TUNE state at or below this error. */
export const IN_TUNE_ENTER_CENTS = 1.5;
/** Leave the IN TUNE state above this error (hysteresis, so the display does not flicker). */
export const IN_TUNE_LEAVE_CENTS = 2.5;
/** The meters show +/- this many cents. */
export const METER_RANGE_CENTS = 50;

// ── Guidance thresholds (see utils/guidance.ts) ───────────────────────────────

/**
 * A raise/lower/in-tune instruction needs a reading that has been valid and steady for this long.
 * 300 ms is longer than the detector's 5-frame median at 33 ms and a typical pluck transient, and
 * short enough that the display still feels live.
 */
export const STABLE_MIN_MS = 300;
/*
 * Readout source. EVIDENCE: validation on real recordings (CP70 and Iowa notes, resampled by an
 * exactly known number of cents, played through the live meter). The
 * partials estimate followed the true shift to 0.26 cents or better with an SD of 0.3-0.7 cents
 * on every note except the CP70 33 bass. The raw f0 peak drifted by 1-5 cents on the same notes
 * and made octave errors on bass notes; it is quantised to about 21 cents per FFT bin in the bass, so it cannot be
 * used to check the partials at any useful level. So the partials estimate is the readout and the
 * guidance value; raw f0 is used only for note identity (which note, how far from the target).
 *
 * Since then the "partials estimate" is the engine's partial-series fit (useEnginePitch.ts). The
 * figures above were measured on its predecessor, an amplitude-weighted mean of the partials.
 */
/**
 * UNSTEADY: the SD of the shown number over the last UNSTEADY_WINDOW_MS above UNSTEADY_SD_CENTS.
 * Real unisons wobble by 1-2 cents (engine finding), and the partials estimate itself has an SD of
 * 0.3-0.7 cents (validation above), so 3 cents over a full second is a reading that is really
 * moving. A tighter limit (1.5 cents over 0.5 s) hid the number on most real notes in the second
 * validation run. The window is time-based so a slow machine does not change the verdict.
 * An unsteady reading keeps its number; only the direction is withheld.
 */
export const UNSTEADY_SD_CENTS = 3;
export const UNSTEADY_WINDOW_MS = 1000;
/** Fewer readings than this in the window give no verdict (too few to judge). */
export const UNSTEADY_MIN_SAMPLES = 3;
/** The detected pitch is a different note when it is more than this many cents from the target. */
export const WRONG_NOTE_CENTS = 50;
/**
 * With only one estimate (no stored partials to cross-check) no instruction is given beyond this
 * error. Inside it the nearest-note test is unambiguous (the neighbour is 100 cents away); outside
 * it a mislabelled or octave-confused reading cannot be told from a real flat or sharp string.
 */
export const SINGLE_ESTIMATE_MAX_CENTS = 25;
/**
 * No instruction when less than this share of the loudest peaks belongs to the measured series (LiveFit.ownShare). Real
 * single notes lie near 1; with other strings as loud as the tuned one the series can be a mix, tens of cents wrong.
 */
export const MIN_OWN_SHARE = 0.6;
/** Detector frames lost for less than this keep the previous guidance (a pluck gap), then fall back to silent. */
export const DROPOUT_HOLD_MS = 200;
/** A reading older than this is not live (the detector holds its last value when it cannot decide). */
export const STALE_READING_MS = 500;
/**
 * A wrong-note reading within this many cents of the selected note, on the neighbouring note, may
 * be a badly flat or sharp string of the selected note (pianos can be 50-100 cents off). Beyond it
 * we do not speculate.
 */
export const NEIGHBOUR_HINT_MAX_CENTS = 150;

/**
 * For a wrong note only the words depend on this: the raw pitch and the partial estimate "agree" when this close.
 * The raw f0 drifted 1 to 5 cents from the true value on real recordings (see "Readout source" above), so two
 * readings of one sound can differ by that much. Where f0 is coarser than that (deep bass) they read as disagreeing.
 */
export const PARTIALS_AGREE_CENTS = 5;

/** Next in-tune state given the previous one (Schmitt trigger). No pitch means not in tune. */
export function nextInTune(prev: boolean, cents: number | null): boolean {
  if (cents === null) return false;
  const abs = Math.abs(cents);
  if (prev) return abs <= IN_TUNE_LEAVE_CENTS;
  return abs <= IN_TUNE_ENTER_CENTS;
}
