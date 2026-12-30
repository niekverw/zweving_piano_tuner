/**
 * Pitch detection algorithms using FFT analysis.
 * Carried over from the first version of this app: HPS, findPeakNear, parabolicCorrection, etc.
 */
import { centsBetween } from '../utils/cents';

/**
 * Parabolic interpolation for sub-bin frequency correction.
 *
 * Interpolates the log magnitude, not the linear one: a window's main lobe is close to a
 * parabola in log magnitude, so this is nearly unbiased, while the linear fit pulls the
 * estimate toward the bin centre (up to ~3 cents at A0 with a 32768-point FFT, where one
 * bin is 84 cents; measured in pitchAccuracy.test.ts). Falls back to the linear fit when a
 * neighbour is zero.
 */
function parabolicCorrection(buf: Float32Array, peakBin: number, len: number): number {
  if (peakBin <= 0 || peakBin >= len - 1) return 0;
  let y1 = buf[peakBin - 1];
  let y2 = buf[peakBin];
  let y3 = buf[peakBin + 1];
  if (y1 > 0 && y2 > 0 && y3 > 0) {
    y1 = Math.log(y1);
    y2 = Math.log(y2);
    y3 = Math.log(y3);
  }
  const denom = 2 * y2 - y1 - y3;
  if (Math.abs(denom) < 1e-10) return 0;
  return Math.max(-0.5, Math.min(0.5, (y3 - y1) / (2 * denom)));
}

/** Find spectral peak near an expected frequency (±10% window). */
export function findPeakNear(
  targetHz: number,
  linBuf: Float32Array,
  numBins: number,
  sampleRate: number,
): { bin: number; freq: number; amp: number; snr: number } | null {
  const lowHz = targetHz * 0.9;
  const highHz = targetHz * 1.1;
  const binLow = Math.max(1, Math.floor((lowHz * numBins * 2) / sampleRate));
  const binHigh = Math.min(numBins - 1, Math.floor((highHz * numBins * 2) / sampleRate));

  let maxAmp = 0;
  let maxBin = -1;
  for (let i = binLow; i <= binHigh; i++) {
    if (linBuf[i] > maxAmp) { maxAmp = linBuf[i]; maxBin = i; }
  }
  if (maxBin < 1) return null;

  // Peak must be above 1% of buffer max
  let bufMax = 0;
  for (let i = 1; i < numBins; i++) if (linBuf[i] > bufMax) bufMax = linBuf[i];
  if (maxAmp < bufMax * 0.01) return null;

  const correction = parabolicCorrection(linBuf, maxBin, numBins);
  const freq = ((maxBin + correction) * sampleRate) / (numBins * 2);

  // Local SNR: peak vs mean of bottom 90% of window bins
  const windowVals: number[] = [];
  for (let i = binLow; i <= binHigh; i++) windowVals.push(linBuf[i]);
  windowVals.sort((a, b) => a - b);
  const cutoff = Math.floor(windowVals.length * 0.9);
  let noiseSum = 0;
  for (let i = 0; i < cutoff; i++) noiseSum += windowVals[i];
  const noiseFloor = cutoff > 0 ? noiseSum / cutoff : 1e-10;
  const snr = noiseFloor > 1e-10 ? maxAmp / noiseFloor : 1;

  return { bin: maxBin, freq, amp: maxAmp, snr };
}

/**
 * Harmonic Product Spectrum (HPS) pitch detection.
 * Multiplies harmonics in the FFT spectrum to enhance the fundamental.
 * Naturally immune to octave errors — a strong partial won't fool it.
 */
export function detectPitchHPS(
  linBuf: Float32Array,
  numBins: number,
  sampleRate: number,
  lowestHz: number,
  highestHz: number,
  numHarmonics = 5,
): number | null {
  const binLow = Math.max(1, Math.floor((lowestHz * numBins * 2) / sampleRate));
  const binHigh = Math.min(numBins - 1, Math.floor((highestHz * numBins * 2) / sampleRate));

  let hpsPeak = 0;
  let peakIdx = -1;
  let hpsSum = 0;
  let hpsCount = 0;

  for (let i = binLow; i < binHigh; i++) {
    if (linBuf[i] <= 0) continue;
    let product = linBuf[i];
    for (let h = 2; h <= numHarmonics; h++) {
      const hBin = Math.round(i * h);
      product *= hBin < numBins ? linBuf[hBin] : 1e-12;
    }
    hpsSum += product;
    hpsCount++;
    if (product > hpsPeak) { hpsPeak = product; peakIdx = i; }
  }

  if (peakIdx < 1 || hpsPeak < 1e-30) return null;

  // Reject if winner isn't significantly above mean — catches noise/rumble
  const hpsMean = hpsCount > 0 ? hpsSum / hpsCount : 0;
  if (hpsPeak < hpsMean * 5) return null;

  const correction = parabolicCorrection(linBuf, peakIdx, numBins);
  return ((peakIdx + correction) * sampleRate) / (numBins * 2);
}

/** With a target note selected the f0 search stays within this many semitones of it (bass octave guard). */
export const TARGET_SEARCH_SEMITONES = 6;

/**
 * One f0 estimate for a frame. With a target: the strongest peak within +-10% of it, else the
 * harmonic product spectrum restricted to the target +-TARGET_SEARCH_SEMITONES, so a weak bass
 * fundamental can never be answered by a candidate an octave or more away (real CP70 A1 and Iowa
 * C2 recordings jumped by octaves when the fallback searched the whole piano range). A different
 * note more than six semitones away simply gives no reading. Without a target: HPS over the
 * whole range.
 */
export function detectF0(
  linBuf: Float32Array,
  numBins: number,
  sampleRate: number,
  targetHz: number | null,
  lowestHz: number,
  highestHz: number,
): number | null {
  if (targetHz !== null) {
    const peak = findPeakNear(targetHz, linBuf, numBins, sampleRate);
    if (peak) return peak.freq;
    const k = Math.pow(2, TARGET_SEARCH_SEMITONES / 12);
    return detectPitchHPS(
      linBuf, numBins, sampleRate,
      Math.max(lowestHz, targetHz / k), Math.min(highestHz, targetHz * k),
    );
  }
  return detectPitchHPS(linBuf, numBins, sampleRate, lowestHz, highestHz);
}

/** Median of pitch history — more robust than mean. */
export function medianPitch(pitchHistory: number[]): number {
  if (pitchHistory.length === 0) return 0;
  const sorted = [...pitchHistory].sort((a, b) => a - b);
  return sorted[Math.floor(sorted.length / 2)];
}

/** Spread of pitch history in cents — used to assess stability. */
export function pitchSpreadCents(pitchHistory: number[]): number {
  if (pitchHistory.length < 2) return 0;
  const sorted = [...pitchHistory].sort((a, b) => a - b);
  const min = sorted[0];
  const max = sorted[sorted.length - 1];
  if (min <= 0) return Infinity;
  return centsBetween(max, min);
}

/** Convert dB FFT buffer to linear magnitude. */
export function dbToLinear(fftBuf: Float32Array): Float32Array {
  const linBuf = new Float32Array(fftBuf.length);
  for (let i = 0; i < fftBuf.length; i++) linBuf[i] = Math.pow(10, fftBuf[i] / 20);
  return linBuf;
}

/** Find overall peak value in a dB FFT buffer. */
export function findOverallPeak(fftBuf: Float32Array): number {
  let peak = -Infinity;
  for (let i = 0; i < fftBuf.length; i++) if (fftBuf[i] > peak) peak = fftBuf[i];
  return peak;
}

/** A line in the spectrum: this much above the noise around it (3 times, about 10 dB). */
const LINE_OVER_NOISE = 3;
/** The noise around a bin is the median over about this many bins, taken per BLOCK bins: wider than a partial. */
const NEIGHBOURHOOD = 32;
const BLOCK = 8;
/** Half the width of a line, in bins (the analyser's Blackman window). */
const HALF_LINE = 4;
/** A line that keeps its level within this all the time is hum; a piano note starts and dies away. */
const STEADY_DB = 1;

/**
 * The noise of the room from the mean spectra of a few spells, one after the other. A person at a piano plays at once,
 * so a note may be sounding in some or all of them. The two quietest spells leave out a note struck in between. A line
 * that changes its level is a note too, and is brought down to the noise around it: taken for noise, it would silence
 * that note.
 */
export function roomNoise(spells: Float64Array[]): Float32Array {
  const bins = spells[0].length;
  const noise = new Float32Array(bins);
  const steady = new Uint8Array(bins);
  const ratio = 10 ** (STEADY_DB / 20);
  for (let i = 0; i < bins; i++) {
    const levels = spells.map((spell) => spell[i]).sort((a, b) => a - b);
    noise[i] = (levels[0] + levels[1]) / 2;
    if (levels[levels.length - 1] <= levels[0] * ratio) steady[i] = 1;
  }
  const measured = noise.slice();
  for (let start = 0; start < bins; start += BLOCK) {
    const from = Math.max(0, start + BLOCK / 2 - NEIGHBOURHOOD / 2);
    const around = measured.slice(from, from + NEIGHBOURHOOD).sort();
    const floor = around[around.length >> 1];
    for (let i = start; i < Math.min(start + BLOCK, bins); i++) {
      if (measured[i] <= LINE_OVER_NOISE * floor) continue;
      // The top of the line decides: the noise makes its slopes unsteady.
      let top = i;
      for (let j = Math.max(0, i - HALF_LINE); j <= Math.min(bins - 1, i + HALF_LINE); j++) if (measured[j] > measured[top]) top = j;
      if (!steady[top]) noise[i] = floor;
    }
  }
  return noise;
}
