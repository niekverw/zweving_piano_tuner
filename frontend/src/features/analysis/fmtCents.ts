import { signedCents } from '../../utils/cents';

/** Cents with their sign and one decimal; a dash when there is no value. */
export const fmtCents = (c: number | null | undefined, digits = 1): string => (c === null || c === undefined ? '–' : signedCents(c, digits));
