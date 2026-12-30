import { measurePitch, type PitchFit } from './measurePitch';
import { PITCH } from './settings';
import { findSpectralPeaks, magnitudeSpectrum } from './spectrum';

/** The measurement, and how much of the sound it is about. */
export interface LiveFit extends PitchFit {
  /**
   * Of the loudest peaks sounding now, the share (0 to 1, by amplitude) that are partials of this fit. Low when other
   * strings ring along: the fit can then be a mix of partials of several strings. 0 without a fit.
   */
  ownShare: number;
  /**
   * The note an octave from the one measured that sounds instead of it (PIT-14, PIT-16), or null. "above": the odd
   * partials of the measured note are missing. "below": there are strong peaks halfway between its partials. The same
   * rule as the engine's `octave_heard`, on the newest second.
   */
  octaveHeard: 'above' | 'below' | null;
}

const LOUDEST = 8;

const dbBetween = (a: number, b: number): number => 20 * Math.log10(a / b);

/** What of the newest sound is the fit's own. */
function heard(samples: Float32Array, sampleRate: number, f0Et: number, fit: PitchFit): Pick<LiveFit, 'ownShare' | 'octaveHeard'> {
  const f0 = fit.f0Hz;
  if (f0 === null) return { ownShare: 0, octaveHeard: null };
  const B = fit.B ?? fit.BAssumed ?? 0;
  const now = samples.subarray(Math.max(0, samples.length - Math.ceil(PITCH.windowS * sampleRate)));
  const { df, mag } = magnitudeSpectrum(now, sampleRate);
  // From below the note an octave down, with a floor narrow enough to tell its peaks from the ones halfway.
  const found = findSpectralPeaks(
    df, mag, Math.max(0.3 * f0Et, 20), Math.min(PITCH.pitchFMaxHz, 0.45 * sampleRate), Math.max(f0Et * 0.25, 15), PITCH.minProminenceDb,
    sampleRate / now.length,
  );
  const peaks = Array.from(found.freq, (hz) => ({ hz, amp: mag[Math.round(hz / df)] }));
  const partialHz = (n: number, base: number, b: number) => n * base * Math.sqrt(1 + b * n * n);
  const near = (hz: number, model: number) => Math.abs(1200 * Math.log2(hz / model)) < PITCH.octaveTolCents;
  /** The number of the partial of (base, b) that a peak is, or null. */
  const numberOf = (hz: number, base: number, b: number): number | null => {
    const r = (hz / base) ** 2;   // = n^2 (1 + b n^2)
    const n = Math.max(1, Math.round(Math.sqrt(b > 0 ? (Math.sqrt(1 + 4 * b * r) - 1) / (2 * b) : r)));
    return n <= PITCH.octaveMaxPartial && near(hz, partialHz(n, base, b)) ? n : null;
  };
  let top = 0, odd = 0, even = 0;
  /** The strongest peak at each odd partial of the note an octave lower. */
  const halfway = new Map<number, number>();
  for (const { hz, amp } of peaks) {
    top = Math.max(top, amp);
    const n = numberOf(hz, f0, B);
    if (n !== null) {
      if (n % 2) odd = Math.max(odd, amp);
      else even = Math.max(even, amp);
    } else {
      // An odd partial of a note an octave lower: half the pitch and, in these terms, a quarter of the B.
      const low = numberOf(hz, f0 / 2, B / 4);
      if (low !== null && low % 2 && low <= PITCH.octaveBelowMaxPartial) halfway.set(low, Math.max(halfway.get(low) ?? 0, amp));
    }
  }
  const [half = 0, second = 0] = [...halfway.values()].sort((a, b) => b - a);
  const below = half > 0 && dbBetween(half, top) > PITCH.octaveBelowHalfDb
    && (half === top || (second > 0 && dbBetween(second, top) > PITCH.octaveBelowSecondDb));
  const loudest = peaks.filter((p) => p.hz >= 0.6 * f0Et).sort((a, b) => b.amp - a.amp).slice(0, LOUDEST);
  const all = loudest.reduce((sum, p) => sum + p.amp, 0);
  const own = loudest.reduce((sum, p) => sum + (numberOf(p.hz, f0, B) !== null ? p.amp : 0), 0);
  return {
    ownShare: all > 0 ? own / all : 0,
    octaveHeard: below ? 'below'
      : even > 0 && dbBetween(odd, even) < PITCH.octaveAboveOddDb ? 'above'
      : null,
  };
}

/** The engine's measurement unchanged, with what the live meter needs to know before it gives a direction. */
export function measureLive(samples: Float32Array, sampleRate: number, f0Et: number, keyB: number | null = null): LiveFit {
  const fit = measurePitch(samples, sampleRate, f0Et, PITCH.pitchSearchCents, keyB);
  return { ...fit, ...heard(samples, sampleRate, f0Et, fit) };
}
