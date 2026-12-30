# Giordano (2015), Railsback stretch from sensory dissonance

Read in full, all pages looked at.

## Reference
N. Giordano, "Explaining the Railsback stretch in terms of the inharmonicity of piano tones and sensory dissonance", J. Acoust. Soc. Am. 138(4), 2359-2366, 2015. DOI 10.1121/1.4931439. CC BY 3.0.

## Question
Do measured piano spectra plus the Plomp-Levelt dissonance of pure tones predict the stretch a tuner made?

## Method (computed; no listeners)
- One piano, the author's Steinway M, tuned by one technician. Every A, C, E, G from A0 to C8, mf, all strings sounding, one microphone, 44.1 kHz; FFT of about 0.75 s after the attack; partial frequencies by peak fit.
- Pure-tone pair (Sethares, Eq. 3-4): d = exp(-3.5 s df) - exp(-5.75 s df), s = 0.24 / (0.021 fmin + 19).
- Two tones: D = 1/2 sum_i sum_j B_ij d(f1i, f2j). B_ij = a1i a2j ("amplitude product", Eq. 6) or min(l1i, l2j) with loudness l ~ 2^(SPL/10) ("minimum loudness", Eq. 7). Each note normalised to equal total power.
- Octaves only. Upper note moved by df1, its partial n by n df1; take the df1 of least D. Octaves are chained from C4, E4, G4, A4 held at 0.

## Results
- Bass needs many partials: at least 16 of the lower and 8 of the upper note for A0-A1 and A1-A2; 6 and 3 for A2-A3 (p. 2364-2365). A1's strongest are n = 7 and 14.
- Matching 2:1 only fits from the middle up and fails in the bass: about -3 at A0 against -56 measured (Fig. 5, approximate).
- Both models (Fig. 6, approximate): A0 -57 / -50 against -56. "Good agreement" above A2, but **no error figure is given**. Read off: misses of up to about 17 cents in the bass, and the two models differ by up to about 13 on single notes, about 6 at the top.
- Changing the width of the dissonance curve: 10x wider, little change; half, extreme bass slightly lower; a tenth, breaks, no minimum for the lowest notes (Fig. 7). Equal-loudness weighting: no significant effect.
- Fig. 4 compares the tuner with Railsback's average and a dotted "Schuck & Young" tuning curve of their piano. **The 1943 paper has no such curve**: it gives calculated tunings (Fig. 11a) and Railsback's average (Fig. 11b); see [schuck1943.md](schuck1943.md). The dotted line reaches about -60 at A0, so it isn't either of them; we don't know where it comes from.

## Sensitivity to partial strengths
Not tested. The evidence is only the two weighting rules (above). No other microphone, position, touch or second take.

## Limits
Author: which weighting is right is unknown; longitudinal and phantom partials judged negligible. Ours: one piano, one tuner; octaves only; agreement judged by eye; the tuner's note-to-note scatter is partly "predicted" because each pair uses the same notes' spectra, so it is not evidence about listening.

## Is there a complete recipe? Is our data enough?
Nearly for one octave pair; not for a curve. Missing: the search range and step, the SPL reference, the cut-off for "significant" partials and noise, whether a is the square root of power, the direction of the chain below C4, and how the other 8 notes of the octave are set.
We store up to 30 partials per note with amplitudes (enough in number), but: the stored frequencies are model positions, not measured peaks; amplitudes are the FFT maximum near them over up to 2 s, scaled to the largest, with no noise threshold (core.py:142-147, 220-238). Re-extraction from the FLAC files would give what the paper uses.

## Advice: do not build it as a tuning method
One piano as validation; result depends on a weighting nobody has chosen (up to about 13 cents on single notes); partial levels depend on the hit (about 5 dB medium to loud). Equal total power removes the overall level, not the change in brightness, and that shifts which partial pairs (2:1, 4:2, 6:3) count. If wanted later: first an evaluation script that runs both weightings on two takes of each note (Iowa mf and ff, our sessions) and reports how far the octaves move. Build only if that is within a cent or two.
