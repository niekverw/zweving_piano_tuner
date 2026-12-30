/** The frequency axis of the Tune spectrum: one place, shared by the spectrum and the partial zoom strip. */
const SPECTRUM_MIN_HZ = 20;
export const SPECTRUM_MAX_HZ = 10000;

const LOG_MIN = Math.log10(SPECTRUM_MIN_HZ);
const LOG_MAX = Math.log10(SPECTRUM_MAX_HZ);

/** Horizontal position of a frequency on the log axis, 0 to `width`. */
export function freqToX(hz: number, width: number): number {
  return ((Math.log10(Math.max(hz, SPECTRUM_MIN_HZ)) - LOG_MIN) / (LOG_MAX - LOG_MIN)) * width;
}

/** The frequency at a horizontal position (inverse of freqToX). */
export function xToFreq(x: number, width: number): number {
  return Math.pow(10, LOG_MIN + (x / width) * (LOG_MAX - LOG_MIN));
}
