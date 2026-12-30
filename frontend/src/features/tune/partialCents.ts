import { centsBetween } from '../../utils/cents';
import { findPeakNear } from '../../audio/pitchDetection';

/** Discard partials deviating more than this from where they should be. */
const PARTIAL_OUTLIER_CENTS = 30;
/** Minimum local SNR to accept a partial reading. */
const PARTIAL_MIN_SNR = 3;
/** Stay this far below Nyquist when looking for partials. */
const NYQUIST_MARGIN_HZ = 50;

/**
 * Where each partial of the note should sit when the note is exactly on target.
 *
 * `storedPartialsHz` was measured at the pitch the note had when it was recorded, which is not
 * the target pitch (recorded vs ET differs by a few cents, more for an out-of-tune piano). Only
 * its shape is used: the ratios to the first partial carry the inharmonicity (n * sqrt(1 + B n^2)).
 * Partial 1 is placed at `targetHz`, the same frequency the live f0 reading is compared with,
 * so both are in the same frame. Nothing here depends on the recorded pitch.
 *
 * Entries that are not finite and positive give NaN, so indexes keep their partial number.
 * Returns null when the first partial is unusable.
 */
export function targetPartialsHz(storedPartialsHz: readonly number[], targetHz: number): number[] | null {
  const first = storedPartialsHz[0];
  if (!(first > 0) || !Number.isFinite(first) || !(targetHz > 0)) return null;
  return storedPartialsHz.map((p) => (p > 0 && Number.isFinite(p) ? targetHz * (p / first) : NaN));
}

/** Raw f0 more than this far from the target (cents) moves the partial search to where f0 says the note is. */
const PARTIAL_RECENTRE_CENTS = 10;
/** ...but only while f0 is still plausibly this note: within this many cents of the target. */
const PARTIAL_RECENTRE_MAX_CENTS = 100;

/**
 * Where to look for the partials: the target, unless raw f0 says the right note is sounding but
 * more than PARTIAL_RECENTRE_CENTS away from it. Then the +-30 cent window is centred on f0 so a string
 * that needs a large pitch raise still gets a reading (CP70 33 at -52 cents fell outside the window
 * around the target). Raw f0 is only good to about 20 cents in the bass (one FFT bin), so the limit
 * is 10 cents, not 30: with a 30 cent limit a bass f0 reading 19 cents off, for a note 32 cents off,
 * never triggered it. The reported cents are always measured from the target, never from f0.
 */
export function partialSearchCentreHz(targetHz: number, f0Hz: number | null): number {
  if (f0Hz === null || !(f0Hz > 0)) return targetHz;
  const off = Math.abs(centsBetween(f0Hz, targetHz));
  return off > PARTIAL_RECENTRE_CENTS && off <= PARTIAL_RECENTRE_MAX_CENTS ? f0Hz : targetHz;
}

/** What the live spectrum shows for one expected partial. */
export interface PartialReading {
  /** Partial number, 1 = the fundamental. */
  n: number;
  /** Where the partial should sit when the note is exactly on target. */
  expectedHz: number;
  /** The accepted spectral peak near it, or null (nothing above the noise, or too far from where it should be). */
  peak: { freq: number; amp: number; snr: number } | null;
  /** The peak's offset from `expectedHz` in cents; null exactly when `peak` is null. */
  cents: number | null;
}

/**
 * The per-partial peak search behind the Spectrum zoom strip: one entry per stored partial, with the
 * peak accepted by the same rules (SNR, distance from where it should be).
 */
export function measurePartials(
  linBuf: Float32Array,
  numBins: number,
  sampleRate: number,
  storedPartialsHz: readonly number[],
  targetHz: number,
  /** Where to search (see partialSearchCentreHz); the reported cents are still from `targetHz`. */
  searchCentreHz: number = targetHz,
): PartialReading[] {
  const targets = targetPartialsHz(storedPartialsHz, targetHz);
  const centres = targetPartialsHz(storedPartialsHz, searchCentreHz);
  if (!targets || !centres) return [];
  const shift = centsBetween(searchCentreHz, targetHz);
  return targets.map((t, i) => {
    const none = { n: i + 1, expectedHz: t, peak: null, cents: null };
    // Not skipping the entry keeps indexes equal to partial numbers; the list is ascending by construction, but nothing here relies on it.
    if (!Number.isFinite(t) || t > sampleRate / 2 - NYQUIST_MARGIN_HZ) return none;
    const peak = findPeakNear(centres[i], linBuf, numBins, sampleRate);
    if (!peak || peak.snr < PARTIAL_MIN_SNR) return none;
    const cents = centsBetween(peak.freq, t);
    if (Math.abs(cents - shift) > PARTIAL_OUTLIER_CENTS) return none;
    return { n: i + 1, expectedHz: t, peak: { freq: peak.freq, amp: peak.amp, snr: peak.snr }, cents };
  });
}
