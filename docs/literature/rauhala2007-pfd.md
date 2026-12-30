# Rauhala, Lehtonen, Valimaki (2007), Partial Frequency Deviation (PFD) inharmonicity estimation

Checked. Page numbers are the JASA-EL page numbers (EL184-EL189).

## 1. Reference and what was read

- Jukka Rauhala, Heidi-Maria Lehtonen, Vesa Valimaki, "Fast automatic inharmonicity estimation algorithm", J. Acoust. Soc. Am. 121(5), EL184-EL189, May 2007. DOI 10.1121/1.2719043 (verified with Crossref and with the PDF itself). A JASA Express Letter, 6 pages.
- Full text read, including Fig. 1-3 and Table 1.
- The issue is **121(5)**, and there are **three authors**. (The two-author Rauhala and Valimaki ICMC-07 paper "F0 estimation of inharmonic piano tones using partial frequencies deviation method" is a different paper that uses the same method for f0, cited by Tuovinen.) The paper attributes the inharmonic comb filter (ICF) to Galembo and Askenfelt (1999), IEEE Trans. Speech Audio Process. 7(2), 197-203.

## 2. The idea in five sentences

Stiff piano strings have overtones that are slightly higher than whole multiples of the base frequency, and the amount is one number B. To find B, guess B, compute where the partials should be, and look at how far the nearest strong spectral peaks are from those guesses. If the guesses drift away from the peaks more and more as the partial number rises, the guess of B was too low or too high, and the direction of the drift says which. The algorithm changes B by a multiplicative step, halves the step each time the direction flips, and stops when the step is tiny. It is a few seconds of work per note, with accuracy comparable to a much slower comb-filter search.

## 3. The method as specified

Model (Eq. 1, p. EL185): f_k = k f0 sqrt(1 + B k^2). The method avoids estimating f0: with f1 the measured first partial, f0 = f1 / sqrt(1+B) (the paper writes f1/(1+B)^-0.5 ... p. EL185), so B is the only unknown.

Steps (Fig. 1 block diagram, text pp. EL185-EL187):
1. Spectrum: FFT of "a long sample from the starting point of the signal", Blackman window, **2^16 points after zero padding** (p. EL185). The length of the sample is not given.
2. f1: pick the highest peak in a given range, refined by three-point parabolic interpolation (p. EL185). In the real-piano test the range is "a major third up and down" around the ET f0 with A4 = 440 Hz (p. EL187), i.e. 2^(+-4/12).
3. Peak reduction: divide the spectrum into subbands of width **5 f1**; keep the **ten highest peaks** in each subband, so about 2 Kmax peaks remain (p. EL185).
4. Iteration (p. EL185-EL186): initial B-hat = **1e-4**. Compute f-hat_k from Eq. 1, quantised to the FFT resolution; for each k take the highest-amplitude peak within [f-hat_k - Df, f-hat_k + Df] with **Df = 0.4 f1**; D_k = f-hat_k - f_k.
5. Trend of D_k: positive if there are more positive differences than negative ones, "for example sign( sum_{k=2}^{Kmax} sign(D_{k+1} - D_k) )" (p. EL186).
6. Update: B-hat <- B-hat x 10^delta; delta has the sign of the trend; initial |delta| = **1**; whenever two successive trends differ, delta is halved.
7. Stop after **40 iterations** or when |delta| < **1e-4**.
8. Optional f1 refinement (p. EL187): same loop but on convexity of D_k (average of the first half of D_k values); f1 <- f1 (1 + mu), mu starts at **0.005**, halved on every change of trend, stop after **100 iterations** or |mu| < **1e-5**; then re-run the B estimation. Used in the real-piano test.
9. Number of partials: **50** for PFD (30 for the ICF reference methods) (p. EL187).
10. Quality indicator: the smoothness of the last D_k curve (p. EL186); no numeric threshold.

Valid range of B: the paper states only that the initial value "should be within the range of typical B values (1e-4 to 1e-3 in piano bass tones)" and "does not need to be very accurate" (p. EL185). There is no stated upper or lower limit. With the multiplicative update the estimate can in principle go anywhere; Fig. 2 shows B-hat going 1e-4 -> 1e-3 -> ... -> 2.5e-4 in 21 rounds.

## 4. Unspecified, ambiguous or internally inconsistent

- **Sign convention.** The text defines D_k = f-hat_k - f_k and says delta "has a positive sign if the trend is positive". With B-hat too small, f-hat_k < f_k, so D_k decreases with k (trend negative), and the stated rule would decrease B-hat further. Fig. 2a (B-hat = 1e-4, target 2.5e-4) shows D_k rising to positive values, so the figure uses D_k = f_k - f-hat_k, in agreement with the update rule but not with the text definition. Our code (`inharmonicity.py`) keeps D = f-hat - f and reverses the rule, which is self-consistent. (Inference from Fig. 2 panels a and b.)
- Length of the analysed segment; position (from the very start, including the attack) versus a steady-state window.
- "Quantised using the FFT resolution": rounding or flooring is not said.
- What to do when no peak lies in the interval for some k (missing D_k); how the trend is computed over gaps.
- Peak picking: "ten spectral peaks" per subband, local maxima presumably; start of subband grid not said.
- How Kmax is limited for notes whose upper partials are above Nyquist or below noise.
- Handling of three-string unisons (parallel partial series); the paper notes the problem but offers nothing (p. EL184).
- The second f1-refinement sign convention (convex/concave) has the same ambiguity as above.

## 5. Data and results

- Synthetic: additive synthesis for keys 1-35 of a piano, typical B per key, partial amplitudes measured from real data with 0-10% random variation, one, two or three strings per key as in a real piano, white noise at SNR 40 dB (first 10 ms), 44.1 kHz. True f0 given to all methods. The authors say test signals are at http://www.acoustics.hut.fi/publications/papers/pfd (old address; they are at https://research.spa.aalto.fi/publications/papers/pfd/, 35 signals with the B of each).
- Real: Steinway grand piano samples of the University of Iowa (theremin.music.uiowa.edu, viewed 4/2/07), keys 1-35, SNR about 35 dB; "correct" B unknown, so reference values were estimated manually.
- Table 1 (p. EL189): RMS error on synthetic tones: ICF 1.19e-6, ICF+ 1.16e-6, PFD 1.19e-6 (ties); real tones, RMS deviation from manual values: ICF 1.73e-5, ICF+ 1.88e-5, PFD **1.66e-5**; run time on real tones PFD 58.4 s versus 313.9 s and 946.5 s. Fig. 2: for a recorded Bb0 (f0 = 32.4 Hz) the final B was 0.0002546.
- Strength: single instrument family (Iowa Steinway), reference B from the authors' own manual reading, error given as one RMS number; fair for the bass (keys 1-35). Nothing on treble notes where B is up to about 1e-2 and few partials exist. Independent comparison by Hodgkinson et al. (2009) found PFD errors about twice those of their MAT method on 16 Iowa Steinway tones (see `hodgkinson2009.md`).

## 6. Testable claims and agreement criteria

| Claim | Test | Agreement criterion (mine) |
|---|---|---|
| PFD recovers B for 40 dB SNR synthetic bass tones to about 1e-6 RMS | Our synthetic piano, keys 1-35 range, B 1e-4..1e-3, 40 dB white noise | RMS error of the same order (a few 1e-6 or less); we also report relative error |
| Works on the Iowa Steinway keys 1-35 to within about 1.7e-5 of a manual reference | Iowa Steinway B recordings; build a manual/"consensus" reference (e.g. fit through peaks picked by hand or the median of several estimators) | RMS deviation <= about 2e-5 |
| Initial B and step choices do not matter much | Start from 1e-5 ... 1e-2 | Final B equal within the stopping tolerance |
| f1 refinement improves B | With/without step 8 | Smaller error with refinement |
| Smoothness of the last D_k indicates accuracy | Correlate residual roughness with |B error| | Positive rank correlation |
| Failure modes unreported in the paper: treble notes, 3 detuned unisons, noisy takes | Detuned-variant benchmark | Report; no paper claim to agree with |

## 7. Software and data availability

- No code was released with the paper (the PDF states none). The test signals and their B values are online (section 5), and so is a Matlab script by the first author. We ran our version on them: PFD-05 in `docs/deviations.md`.
- Hodgkinson et al. 2009 re-implemented it in Matlab for comparison, without publishing code.
