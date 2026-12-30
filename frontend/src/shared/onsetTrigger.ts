/**
 * Decides, from successive magnitude spectra, when the selected key has been struck.
 *
 * Only the frequencies the key can produce count: from just below its fundamental (rumble and pedal thumps lie
 * under that) up to its tenth partial, or higher in the bass, where the loudest partial is often the 15th to 21st.
 * The rise in that band must stand out from the recent background AND be large compared with what is already
 * sounding, so a note that is still ringing, with its beats, does not start the next take.
 *
 * The numbers were chosen on one 88-key recording session: every usable note fires within 0.1 s, also when struck
 * again over its own ringing.
 */
const BAND_LOW = 0.75;             // x the key's fundamental
const BAND_HIGH_PARTIAL = 10;      // x the key's fundamental ...
const BAND_HIGH_MIN_HZ = 2000;     // ... but at least this
const MIN_RISE = 0.005;            // summed linear magnitude
const RISE_OVER_BACKGROUND = 8;    // x the median rise of the recent frames
const RISE_OVER_SOUNDING = 0.4;    // x the level already in the band
const SETTLE_FRAMES = 6;           // the analyser fills up from silence first
const MIN_HISTORY = 6;
const MAX_HISTORY = 30;            // about 1 s

interface OnsetTrigger {
  /** Feed the next spectrum (linear magnitudes); true when the key was struck in this frame. */
  push(magnitudes: Float32Array): boolean;
}

function median(values: readonly number[]): number {
  const s = [...values].sort((a, b) => a - b);
  const mid = s.length >> 1;
  return s.length % 2 ? s[mid] : (s[mid - 1] + s[mid]) / 2;
}

/** `binHz` is the spacing of the spectrum bins; without `expectedHz` the whole spectrum counts. */
export function createOnsetTrigger(binHz: number, expectedHz?: number): OnsetTrigger {
  const low = expectedHz ? Math.ceil((BAND_LOW * expectedHz) / binHz) : 0;
  const high = expectedHz ? Math.floor(Math.max(BAND_HIGH_PARTIAL * expectedHz, BAND_HIGH_MIN_HZ) / binHz) : Infinity;
  let previous: Float32Array | null = null;
  let frames = 0;
  const history: number[] = [];

  return {
    push(magnitudes) {
      const prev = previous;
      previous = magnitudes.slice();
      if (!prev) return false;
      let rise = 0;
      let sounding = 0;
      for (let i = low; i < magnitudes.length && i <= high; i++) {
        rise += Math.max(0, magnitudes[i] - prev[i]);
        sounding += prev[i];
      }
      if (++frames <= SETTLE_FRAMES) return false;
      if (history.length >= MIN_HISTORY
        && rise > Math.max(MIN_RISE, RISE_OVER_BACKGROUND * median(history))
        && rise > RISE_OVER_SOUNDING * sounding) return true;
      history.push(rise);
      if (history.length > MAX_HISTORY) history.shift();
      return false;
    },
  };
}
