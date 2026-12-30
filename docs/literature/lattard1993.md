# Lattard (1993), tuning simulation from measured partials

Read in full, all pages looked at.

## Reference
J. Lattard, "Influence of inharmonicity on the tuning of a piano - Measurements and mathematical simulation", J. Acoust. Soc. Am. 94(1), 46-53, 1993. DOI 10.1121/1.407059 (Crossref).

## Question
Can the temperament octave of a given piano be worked out on paper from its measured partials?

## Recipe
1. Set F3-F4 to equal temperament (may be skipped if close), one string per note.
2. Measure f1 to f5 of the 13 notes (zero-beating a generator, counter, filter, LED strobe).
3. I_n = f_n - n f1 in Hz. **Held constant** while f1 moves within +-0.5 %.
4. Beat of an interval with lower a, upper b: b = p f1(b) - q f1(a) + I_p(b) - I_q(a). Pairs (p,q): fifth (2,3), fourth (3,4), major third (4,5), major sixth (3,5). Octave: f1(F4) - 2 f1(F3) - I_2(F3).
5. 27 intervals (6 fifths, 8 fourths, 9 thirds, 4 sixths). A stays at its pitch; adjust the other 12 by hand, f1 = ET (1 + C/10000), until the beats are "acceptable". **No target function or criterion.**
6. Manual version: first set thirds and sixths to the beats of harmonic ET, compute fifths and fourths, then compromise.
7. Other octaves: not specified (a tuner friend helped; two lowest by ear).
Eq. 2: f_n = n f1 [1 + B/2 (n^2 - 1)].

## Results
- One 2.36 m Bechstein (Tables I-IV): solution within -1.1 to +0.8 cents of ET (A3 = 221.72), -4.3 to +1.7 from the starting state; F3-F4 0.74 cent wide.
- Beats (Hz): thirds 6.86 to 11.18, sixths 8.31 to 9.54, fourths 0.82 to 1.45, fifths -0.54 to -0.69. Harmonic ET would give thirds 6.98-11.09 and fourths 0.80-1.19 (our calculation; our recomputation of the paper's beats matches it).
- Measured I_5 is irregular (8.31 Hz at Eb4 against 8.42 at D4); I_5 computed from string sizes is smooth (Fig. 1). The I_n from I_5 by (n^3-n) fit F3-B3, less so C4-F4.
- "Several other pianos": agreement with the ear "generally satisfying", no data.

## Limits
Author: no error estimate for the frozen-I assumption across 12 linked intervals. Ours: one documented piano, the author's own judgement, no listeners, no comparison with a tuner's tuning.

## Against CRI (cri.py, tuovinen2019.md)
| | Lattard | CRI as we have it |
|---|---|---|
| Keys | F3-F4 | all 88 |
| Data | measured f1-f5, Hz offsets | B and f0 (MAT), stiff-string law |
| Intervals | 5th, 4th, M3, M6, octave | those pairs plus octave, 10th, 12th, double octave and more |
| Solving | all at once, by hand, by judgement | one key at a time, fixed order, geometric mean, no iteration |
| Target | beat rates near harmonic ET | ET cents between the matching partials |

The partial pairs of the four temperament intervals are the same as ours (cri.py RATIOS).

## For our app
Nothing to build. Two ideas: measured partials keep irregularities that a B fit smooths away; a table of beat rates across the temperament octave is a way to check any curve.
