/** The stiff-string arithmetic of the technical review (docs/literature/README.md has the derivation). All results in cents. */

/** Partial n of a stiff string, with f0 = 1. */
export const partial = (n: number, B: number) => n * Math.sqrt(1 + B * n * n);

/** How far the sounding first partial lies above the model's f0. */
export const firstPartialShift = (B: number) => 600 * Math.log2(1 + B);

/** How much wider than 2:1 an octave is, in f0, when partial 2j of the lower note meets partial j of the upper one. */
export const octaveWidening = (j: number, lowerB: number, upperB: number) =>
  600 * Math.log2((1 + 4 * j * j * lowerB) / (1 + j * j * upperB));

/** Young's b (cents per n²) as B: δ = 600 log2(1 + B n²) ≈ (600 / ln 2) B n². */
export const fromYoung = (b: number) => (b * Math.LN2) / 600;
