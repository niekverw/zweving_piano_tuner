/**
 * The generic stretch: what tuners did on average on 16 grand pianos (Railsback 1938), as a target for f0, the model
 * fundamental, in cents from equal temperament with A4 = 0. Read from the graph in Schuck and Young (1943, Fig. 11b),
 * smoothed and rounded to half a cent; C8 is not in that graph and continues the line.
 * The graph shows the sounding first partial, which lies 600 log2(1 + B) cents above f0. That is taken off here, with
 * the average B of Young (1952) and relative to A4: 1 cent at A5, 6 at C7, 18 at C8. See REF-01 in docs/deviations.md.
 * Sparse anchor points; interpolated linearly to all MIDI notes.
 */
const REFERENCE_ANCHORS: Array<[number, number]> = [
  [21, -34.5], [24, -27], [27, -20.5], [30, -15], [33, -11], [36, -8], [42, -4], [48, -3.5], [54, -2], [60, -1.5],
  [66, -0.5], [69, 0], [78, 0], [84, 0.5], [87, 1.5], [90, 2.5], [93, 4.5], [96, 5.5], [99, 6.5], [102, 8],
  [105, 12], [108, 18],
];

/** Interpolated deviations for every MIDI note 21–108. */
export const RAILSBACK_REFERENCE_DEVIATIONS: Record<number, number> = (() => {
  const result: Record<number, number> = {};
  for (let midi = 21; midi <= 108; midi++) {
    // Find surrounding anchors
    let lo = REFERENCE_ANCHORS[0];
    let hi = REFERENCE_ANCHORS[REFERENCE_ANCHORS.length - 1];
    for (let i = 0; i < REFERENCE_ANCHORS.length - 1; i++) {
      if (REFERENCE_ANCHORS[i][0] <= midi && REFERENCE_ANCHORS[i + 1][0] >= midi) {
        lo = REFERENCE_ANCHORS[i];
        hi = REFERENCE_ANCHORS[i + 1];
        break;
      }
    }
    if (lo[0] === hi[0]) {
      result[midi] = lo[1];
    } else {
      const t = (midi - lo[0]) / (hi[0] - lo[0]);
      result[midi] = lo[1] + t * (hi[1] - lo[1]);
    }
  }
  return result;
})();
