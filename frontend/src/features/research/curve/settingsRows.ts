import { formatB } from '../../../shared/formatB';
import { key, LINE, MEASURE, VALUES } from './data';

export type Setting = keyof (typeof LINE & typeof VALUES & typeof MEASURE);
/** `of`: the settings this row is about (a test checks that each one is here or in one of the lists below). */
interface SettingsRow { of: Setting[]; what: string; value: string }

const times = (v: number) => `${+v.toFixed(2)} times`;

/** The five steps from recording to curve, each with the settings that a reader needs no formula for. */
export const STEPS: { title: string; settings: SettingsRow[] }[] = [
  { title: 'Measure the notes', settings: [
    { of: ['analysis_window_s', 'onset_skip_ms'], what: 'Which part of the recording we use', value: `${MEASURE.analysis_window_s} seconds, starting ${MEASURE.onset_skip_ms / 1000} seconds after the note begins` },
    { of: ['partials_ceiling_hz', 'partials_min', 'partials_max'], what: 'How many partials PFD and NMF look at (the two ways to measure stiffness)', value: `All partials up to ${MEASURE.partials_ceiling_hz.toLocaleString('en-US')} Hz, with a minimum of ${MEASURE.partials_min} and a maximum of ${MEASURE.partials_max}` },
  ] },
  { title: 'Decide which measurements count', settings: [
    { of: ['b_prior_midi60', 'b_prior_octave_factor'], what: 'Young’s rule: the usual stiffness of a plain steel string', value: `B is ${formatB(MEASURE.b_prior_midi60)} at C4 and doubles every ${Math.round(12 / Math.log2(MEASURE.b_prior_octave_factor))} keys (Young 1952)` },
    { of: ['b_min_abs', 'b_low_factor', 'b_max_abs'], what: 'Which stiffness is possible for a key', value: `At least 1/${VALUES.b_low_factor} of Young’s rule for that key, never below ${VALUES.b_min_abs.toFixed(6)}, and at most ${VALUES.b_max_abs}` },
    { of: ['b_agree_ratio'], what: 'When the two measurements are close', value: `When the higher one is at most ${times(VALUES.b_agree_ratio)} the lower one` },
    { of: ['b_neighbour_factor', 'b_neighbour_keys', 'b_neighbour_keys_max', 'b_neighbour_min'], what: 'When a stiffness is too far from the keys around it', value: `When it’s more than ${times(VALUES.b_neighbour_factor)} what those keys suggest, or less than 1/${VALUES.b_neighbour_factor} of it. We look at the notes within ${VALUES.b_neighbour_keys} keys. If there are fewer than ${VALUES.b_neighbour_min}, we look further, up to ${VALUES.b_neighbour_keys_max} keys away` },
    { of: ['weight_high', 'weight_low', 'weight_unknown', 'fit_b_min_partials', 'fit_b_high_confidence_partials'], what: 'How much a measurement counts for the line', value: `Normally ${LINE.weight_high}. It’s ${LINE.weight_low} if PFD failed and we had only ${MEASURE.fit_b_min_partials} or ${MEASURE.fit_b_high_confidence_partials - 1} partials to calculate the stiffness from, and ${LINE.weight_unknown} if only NMF gave a result` },
  ] },
  { title: 'Draw the stiffness line', settings: [
    { of: ['huber_k'], what: 'When a measurement has less influence on the line', value: `When it’s more than ${LINE.huber_k} times the usual distance away from the line (Huber 1964)` },
    { of: ['prior_from_midi', 'prior_to_midi', 'prior_weight'], what: 'How much the older measurements help at the top', value: `From ${key(LINE.prior_from_midi)} to ${key(LINE.prior_to_midi)}, Young’s rule counts as much as ${LINE.prior_weight} notes together` },
    { of: ['break_min_midi', 'break_max_midi'], what: 'Where the line can have a step', value: `From ${key(LINE.break_min_midi)} to ${key(LINE.break_max_midi)}` },
    { of: ['break_min_gain', 'break_min_step_ln'], what: 'When a step is clear enough', value: `When it makes the misfit of the line (see the formulas) at least ${Math.round(LINE.break_min_gain * 100)}% smaller, and the stiffness on one side is at least ${+Math.exp(LINE.break_min_step_ln).toFixed(1)} times that on the other` },
  ] },
  { title: 'Calculate the octaves', settings: [
    { of: ['pair_anchors', 'double_octave_anchors'], what: 'Which partials line up', value: 'See the table under “Mild, Normal, Wide and Even bass”. The choice at A3 and A4 comes from the Entropy Piano Tuner' },
  ] },
  { title: 'Build outward from A4', settings: [
    { of: ['break_echo_smoothing'], what: 'Even bass', value: `${LINE.break_echo_smoothing === 0 ? 'Off' : 'On'}, unless you choose otherwise` },
  ] },
];

/** Settings that the page names elsewhere: in the steps, or with the formulas. */
export const ELSEWHERE: Setting[] = ['exclude_doubtful', 'min_notes', 'min_bass_notes', 'bass_reach_keys', 'min_scale_ln'];

/** Settings that the page leaves to the code it links to: fine points of measuring, switches, and what doesn't change the curve. */
export const IN_THE_CODE: Setting[] = [
  'window_s', 'window_hop_s', 'pfd_min_partials', 'pfd_max_residual_cents', 'pfd_fit_agreement_ratio', 'fit_b_max_residual_cents', 'treble_midi', 'b_range_factor',
  'b_neighbour_check', 'break_enabled', 'anomaly_k', 'stretch',
];
