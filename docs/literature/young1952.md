# Young (1952), inharmonicity of plain wire piano strings

Read in full (scan; pages looked at).

**Reference.** R. W. Young, "Inharmonicity of plain wire piano strings", J. Acoust. Soc. Am. 24(3), 267-273, 1952. DOI 10.1121/1.1906888.

**Question.** How inharmonic are plain steel strings in real pianos, and does stiffness alone explain it?

**Method.** Measurement and theory. Stroboconn readings (whole cents, error usually under 1 cent) of modes 1-4; b fitted to the differences between modes (Eq. 12). Three Steinways (D concert grand, A grand, 40 upright): middle string of each group, consecutive strings. Mason & Hamlin B, Kranich & Bach (grands), George Steck (upright): four strings an octave. Table II adds Starck and Haddorff from older data (three and two strings), so eight pianos are listed, six measured here. Readings stop at B7, so there is no measured b in the top octave; above about D#6 only modes 1-2 (standard error about 0.5 cent/n², below that 0.1; p. 270).

**Definition.** Cents of mode n above n times the flexible-string fundamental ν0: δ = b n² (Eqs. 3, 7), b = 3.4e13 d²/(ν0² l⁴) (cm, Hz; Eq. 9). ν0 is our f0, so δ = 1200 log2 √(1+B n²) ≈ (600/ln 2) B n² = 865.6 B n², **B = b/865.6**.

**Results.**
- Middle C: b about 0.3 cent/n², i.e. 1.2 cents on mode 2: B = 0.3/865.6 = **3.47e-4** (p. 272).
- From middle C up it doubles every 8 semitones (abstract): x2.83 per octave.
- Table II (p. 269), b = K·10^(qS), S = semitones from A4. Six measured pianos: K = 0.57-0.76, q = 0.036-0.047, so **x2.7 to x3.7 per octave, mean x3.06**. Starck and Haddorff give q = 0.029 (x2.2), which Young calls suspect.
- Spread at A4: uprights K above 0.7, grands below. Calculated from K and q: B at C4 2.5e-4 to 4.2e-4; C6 2.6e-3 to 3.3e-3; F#6 4.4e-3 to 6.4e-3.
- Drawn curves at C7 (Figs. 2-7, approximate): b about 5 to 8, B 5.5e-3 to 9e-3. Top points mostly on or under the curves. The Steinway 40 flattens above G#5 (Fig. 4; frame bar).
- Measured and calculated agree (curves within 2% of the calculated values): practically all of it is stiffness (p. 270).
- Below middle C, larger pianos have less. Wound strings were not studied.

**Limits.** Author: the formula is not checked in the top octave; the pianos are not necessarily a good sample; wire properties assumed. Mine: old US pianos; whole-cent readings; "1.2" and "8 semitones" are round numbers; no table of per-string data.

**For the app.**
- PIT-06/PIT-11 matches the headline rule exactly: 3.47e-4·2^((m-60)/8).
- At A4 the prior is b = 0.655; the mean K of the six is 0.653. Only the slope differs: with mean q = 0.0405 the pianos lie above the prior by about 10% at C6, 15% at F#6, 30% at C8 (extrapolated). So "x3 per octave fits MIDI 84-90 better" **agrees with Table II**; the paper does not show the prior to be badly low. The gap is tiny against the band of x3. Rigaud et al. find x3.04 on six other pianos and quote this paper as x3.10 ([rigaud2013.md](rigaud2013.md)).
- Above C7 neither 2.2e-2 at C8 nor any other value comes from Young's measurements.
- Below middle C the trend is not Young's: using it there (BV-01) is our extrapolation. CP70 strings are wound below F4: outside this paper.
- A possible change (mean slope) would need the real sets first; not proposed on this alone.
- There is no 2:1 octave rule in it (RB-03): tuning is left to a companion paper (p. 272).
- "Eight semitones" is a summary: single pianos double every 6.4 to 8.4 semitones.
