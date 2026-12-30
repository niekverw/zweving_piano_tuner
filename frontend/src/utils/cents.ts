/** Cents, the one unit of pitch difference in the app: 1200 to the octave. */

/** How far `hz` lies from `refHz`, in cents: positive when it is higher. */
export function centsBetween(hz: number, refHz: number): number {
  return 1200 * Math.log2(hz / refHz);
}

/** The frequency `cents` away from `refHz`. */
export function centsToHz(refHz: number, cents: number): number {
  return refHz * Math.pow(2, cents / 1200);
}

/**
 * A cents value with a sign and fixed decimals: "+1.8", "−0.4". A value that rounds to zero is "0.0",
 * without a sign, so a reading is never shown as "−0.0". The unit is added by the caller (small and dim).
 */
export function signedCents(cents: number, digits = 1): string {
  const text = Math.abs(cents).toFixed(digits);
  if (Number(text) === 0) return (0).toFixed(digits);
  return `${cents < 0 ? '−' : '+'}${text}`;
}
