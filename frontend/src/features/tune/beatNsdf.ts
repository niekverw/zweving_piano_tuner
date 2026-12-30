/**
 * NSDF-based beat rate detection for amplitude envelopes.
 *
 * The key challenge for piano: the amplitude envelope is a *decaying* signal
 * (the note dies away after the hammer strike). A monotone decay has NSDF ≈ 1
 * at every lag because every lag looks like a shifted version of the same slope.
 * This masks any beat oscillation riding on top of the decay.
 *
 * Solution: **decay normalization** — fit a local exponential decay to the
 * envelope and divide it out before DC removal. This flattens the envelope to
 * a roughly constant level, leaving only the beat modulation visible to NSDF.
 *
 * Pipeline per call:
 *   1. Extract N samples from ring buffer
 *   2. Fit exponential decay via log-linear least squares
 *   3. Divide by decay model (flatten the envelope)
 *   4. DC removal (subtract mean of normalized signal)
 *   5. NSDF autocorrelation → find first peak above threshold
 *   6. Parabolic interpolation → beat rate in Hz
 */

/**
 * What the live beat meter can resolve. The spectrum it reads each frame covers 32768 samples (0.74 s at
 * 44.1 kHz), so two partials closer than about 1.3 Hz are not separate lines and their beating shows as a
 * swell in the band; faster beats are two resolved lines and show no swell. At the slow end the 8.5 s history
 * must hold at least two periods. Outside this range the meter says nothing instead of a number.
 */
export const LIVE_MIN_BEAT_HZ = 0.25;
export const LIVE_MAX_BEAT_HZ = 1.0;
/** RMS of the envelope ripple, relative to its level, below which there is no beat. */
const MIN_MODULATION_DEPTH = 0.1;

/**
 * What to show in the "Live" column for one interval. "outOfRange" when the theory rate is above what the live meter can
 * resolve (any live number there would be an artefact). Otherwise, only while a tone is heard: the measured rate, or
 * "below" for a theory rate under the range. "none" (a dash) when there is nothing to say yet.
 */
export function liveBeatCell(measuredHz: number | null, theoryHz: number | null, toneHeard: boolean): { kind: 'rate'; hz: number } | { kind: 'below' } | { kind: 'none' } | { kind: 'outOfRange' } {
  if (theoryHz !== null && theoryHz > LIVE_MAX_BEAT_HZ) return { kind: 'outOfRange' };
  if (!toneHeard) return { kind: 'none' };
  if (measuredHz !== null) return { kind: 'rate', hz: measuredHz };
  if (theoryHz !== null && theoryHz < LIVE_MIN_BEAT_HZ) return { kind: 'below' };
  return { kind: 'none' };
}

interface NsdfScratch {
  sig: Float32Array;
  sumSq: Float64Array;
  nsdf: Float32Array;
}

/**
 * Create pre-allocated scratch buffers for a given history length.
 * Call once at loop start — reused every detection frame to avoid GC pressure.
 */
export function createNsdfScratch(histLen: number): NsdfScratch {
  return {
    sig: new Float32Array(histLen),
    sumSq: new Float64Array(histLen + 1),
    nsdf: new Float32Array(histLen + 1),
  };
}

/**
 * Detect beat rate from an amplitude envelope ring buffer using NSDF.
 *
 * @param envelope - Ring buffer of amplitude samples
 * @param writeIdx - Current write position (total samples written, may exceed len)
 * @param len      - Ring buffer capacity
 * @param fps      - Measured frame rate (samples per second)
 * @param scratch  - Pre-allocated work buffers
 * @param minThreshold - Minimum NSDF peak height to accept (0–1)
 * @param maxFrames - Cap how many frames to analyze (from writeIdx backwards)
 * @returns Detected beat rate in Hz, or null if no periodic structure found
 */
export function detectBeatRate(
  envelope: Float32Array,
  writeIdx: number,
  len: number,
  fps: number,
  scratch: NsdfScratch,
  minThreshold: number = 0.15,
  maxFrames?: number,
): number | null {
  const filled = Math.min(maxFrames ?? writeIdx, writeIdx, len);
  if (filled < 30) return null;

  const n = filled;
  const { sig, sumSq, nsdf } = scratch;

  // 1. Extract chronological signal from ring buffer
  for (let i = 0; i < n; i++) {
    sig[i] = envelope[(writeIdx - n + i + len) % len];
  }

  // 2. Decay normalization via log-linear least squares.
  //    Model: amp(t) = A * exp(b * t)  →  log(amp) = log(A) + b*t
  //    Fit log(amp) ~ a + b*i using only positive samples.
  //    Then divide sig[i] by exp(a + b*i) to flatten the decay.
  {
    let sumI = 0, sumLogV = 0, sumI2 = 0, sumILogV = 0, cnt = 0;
    for (let i = 0; i < n; i++) {
      if (sig[i] > 1e-10) {
        const lv = Math.log(sig[i]);
        sumI += i; sumLogV += lv;
        sumI2 += i * i; sumILogV += i * lv;
        cnt++;
      }
    }
    if (cnt > 10) {
      const denom = cnt * sumI2 - sumI * sumI;
      if (Math.abs(denom) > 1e-10) {
        const b = (cnt * sumILogV - sumI * sumLogV) / denom;
        const a = (sumLogV - b * sumI) / cnt;
        // Only apply if decay is actually present (b < -1e-4 per frame = any decay)
        if (b < -1e-4) {
          for (let i = 0; i < n; i++) {
            const model = Math.exp(a + b * i);
            if (model > 1e-10) sig[i] /= model;
          }
        }
      }
    }
  }

  // 3. DC removal — after normalization the signal should oscillate around ~1.
  //    Subtract mean so the beat oscillation is centred on zero.
  let mean = 0;
  for (let i = 0; i < n; i++) mean += sig[i];
  mean /= n;
  const rawMean = mean;
  for (let i = 0; i < n; i++) sig[i] -= mean;

  // 4. Check remaining signal has energy after DC removal
  let energy = 0;
  for (let i = 0; i < n; i++) energy += sig[i] * sig[i];
  if (energy < 1e-14) return null;
  // A beat is a swell and fade of real depth. Ripple of a few percent left after the decay is removed is
  // not a beat; it must not produce a rate.
  if (Math.sqrt(energy / n) / Math.max(rawMean, 1e-12) < MIN_MODULATION_DEPTH) return null;

  // 5. NSDF: nsdf[lag] = 2·Σ(sig[i]·sig[i+lag]) / (Σsig[i]² + Σsig[i+lag]²)
  // Only periods the window can resolve and the history can show twice (see LIVE_MIN/MAX_BEAT_HZ). A peak
  // near the longest lag is not a beat: it was what made every interval read the same slow "rate".
  const minLag = Math.max(2, Math.floor(fps / LIVE_MAX_BEAT_HZ));
  const maxLag = Math.min(Math.floor(n / 2), Math.floor(fps / LIVE_MIN_BEAT_HZ));
  if (minLag >= maxLag) return null;

  sumSq[0] = 0;
  for (let i = 0; i < n; i++) sumSq[i + 1] = sumSq[i] + sig[i] * sig[i];

  let globalMax = 0;
  // From lag 2, so a beat too fast to resolve shows up as a first peak below minLag and is refused, not mistaken
  // for a slower one at a multiple of its period.
  for (let lag = 2; lag <= maxLag; lag++) {
    const count = n - lag;
    let cross = 0;
    for (let i = 0; i < count; i++) cross += sig[i] * sig[i + lag];
    const denom = sumSq[count] + (sumSq[n] - sumSq[lag]);
    const val = denom > 1e-14 ? (2 * cross) / denom : 0;
    nsdf[lag] = val;
    if (val > globalMax) globalMax = val;
  }

  // Adaptive threshold: first peak above 50% of global max (min = minThreshold).
  // Piano envelopes with only 2-3 beat cycles visible produce modest NSDF peaks;
  // 70% was too aggressive and missed real detections.
  const threshold = Math.max(minThreshold, 0.5 * globalMax);

  // 6. Find first peak above threshold (earliest = fundamental beat period)
  let bestLag = -1;
  let bestVal = 0;
  for (let lag = 3; lag < maxLag; lag++) {
    if (nsdf[lag] > nsdf[lag - 1] && nsdf[lag] >= nsdf[lag + 1] && nsdf[lag] > threshold) {
      bestLag = lag;
      bestVal = nsdf[lag];
      break;
    }
  }
  if (bestLag < minLag) return null;     // none, or faster than the window resolves

  // Half-period check: if bestLag/2 also has a strong NSDF peak (>0.6× bestVal),
  // the true period is half — NSDF found a double-period due to envelope asymmetry.
  const halfLag = Math.round(bestLag / 2);
  if (halfLag >= minLag) {
    let halfPeak = 0;
    for (let l = Math.max(minLag, halfLag - 2); l <= Math.min(maxLag, halfLag + 2); l++) {
      if (nsdf[l] > halfPeak) halfPeak = nsdf[l];
    }
    if (halfPeak > bestVal * 0.6) {
      bestLag = halfLag;
      bestVal = halfPeak;
    }
  }

  // Parabolic interpolation for sub-sample precision
  const vl = nsdf[bestLag - 1] ?? 0;
  const vr = nsdf[bestLag + 1] ?? 0;
  const denom2 = 2 * (2 * bestVal - vl - vr);
  const refinedLag = denom2 > 1e-6 ? bestLag + (vl - vr) / denom2 : bestLag;

  return fps / refinedLag;
}
