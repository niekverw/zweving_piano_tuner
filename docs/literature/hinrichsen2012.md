# Hinrichsen (2012), Entropy-based tuning of musical instruments

Checked. Page numbers refer to the arXiv v2 PDF: https://arxiv.org/abs/1203.5101v2.

## 1. Reference and what was read

- Haye Hinrichsen, "Entropy-based tuning of musical instruments", Revista Brasileira de Ensino de Fisica 34(2), 2012, pp. 1-8 (journal DOI 10.1590/S1806-11172012000200004, verified via Crossref). Preprint: arXiv:1203.5101v2, 2 Apr 2012.
- Read: the arXiv v2 preprint, not the journal version. The two were not compared.
- Full text read (all 13 pages, equations checked on page images where the text extraction was doubtful, for example Eq. 8 and 9).

## 2. The idea in five sentences

A piano sounds "in tune" when the overtones of different notes line up, so that the ear sees an ordered pattern. Hinrichsen measures how ordered by the Shannon entropy of the spectrum: when partials coincide, the summed spectrum has fewer, sharper peaks, and its entropy is lower. He records all 88 keys, adds their (ear-weighted, log-frequency-binned) spectra, and slides each key's spectrum up or down in 1-cent steps, keeping a move only when the entropy of the sum goes down. The result for one upright piano has the usual stretch (bass flat, treble sharp) and similar note-to-note wiggles as the aural tuner's curve. The author calls the method immature: results differ from run to run, and it was tested on a single instrument.

## 3. The method as specified

Inharmonicity model (Sec. 3, p. 5, Eq. 3): f_n proportional to n f_1 sqrt(1 + B n^2). The text gives B from about 0.0002 (bass) to 0.4 (treble) for a piano (p. 5; printed version p. 2301-4), but Fig. 4, which it points to, ends near 0.02: don't use the 0.4. The paper writes f_1 for "the fundamental"; it never says whether this is the nominal f0 or the measured first partial. Eq. 4 only works with the measured first partial (see item 4 below).

Reference method that the paper contrasts with (Sec. 4, pp. 6-7, Eq. 4): the "4:2" octave stretch. With r_n^(k) = f_n^(k) / f_1^(k), the condition that partial 4 of key k meets partial 2 of key k+12 is

    f_1^(k+12) / f_1^(k) = r_4^(k) / r_2^(k+12)

Taking logarithms gives K-12 linear equations for K unknown f_1; the remaining 12 unknowns come from the A440 reference and a temperament choice; ET is approximated "by a quadratic penalty function for the change of adjacent interval ratios". A "6:3" scheme gives a larger stretch; "the overall magnitude of the stretch is ... a matter of taste" (p. 7).

Psychoacoustic preprocessing (Sec. 5, pp. 8-9):
- Power spectrum I(f) = |p~(f)|^2 (Eq. 5-6), SPL L(f) = 10 log10(I/I0) (Eq. 7), I0 "the hearing threshold" (numeric value not given).
- A-weighting R_A(f) (Eq. 8) with the constants 20.6, 107.7, 737.9, 12200 Hz; L_A = (2.0 + 20 log10 R_A) and L (Eq. 9). The typeset Eq. 9 has no operator between the two factors (page image checked); the natural reading is addition in dB. This is an ambiguity.
- Loudness N(f) (Eq. 10): 2^((L_A-40)/10) above 40 dBA, (L_A/40)^2.86 below.
- Just noticeable difference (Eq. 11): 3 Hz for f <= 500 Hz, 0.006 f above.

Entropy (Fig. 7, p. 9): for two Gaussians the entropy drops when they overlap (H about 4.094 when separated, about 2.094 when coincident). My check: 2 x (0.5 log2(2 pi e)) = 4.094, so the figure uses the un-normalised sum of two unit-area Gaussians (difference 2 bits); a normalised distribution would give 3.047 and 2.047 (difference 1 bit). The Appendix definition (normalised p_m) is therefore not what Fig. 7 plots, though the qualitative point is unchanged.

Algorithm (Sec. 6, p. 10, and Appendix A, pp. 12-13):
1. Record all keys k = 1..K (K = 88) as WAV at S = 44100 Hz, about T = 20 s each. FFT of the whole recording; frequency of component q is q/T.
2. Bin the power spectrum on a logarithmic grid: f(m) = 10 Hz x 2^(m/1200), m = 0..12000 (10 Hz to about 10 kHz), one cent per bin (Eq. A.1; exponent garbled in the text layer, read from "adjacent bins differ by ... one cent"). No window function is mentioned.
3. Convert to A-weighted SPL L_m^(k) (step iv).
4. Remove the recorded pitch deviations: set the first partial of each key to ET, f_1 = 440 x 2^((k-k0)/12) Hz, with k0 = A440 (step v). This is the start state: ET, no stretch.
5. Virtual tuning = shifting the array index by c cents (m -> m - c).
6. Monte Carlo loop: (i) change one key's pitch by +-1 cent; (ii) p_m = sum over k of L_m^(k); (iii) normalise sum_m p_m = 1; (iv) H = -sum p_m ln p_m; (v) keep the change if H decreases, otherwise restore. Repeat "until no further changes take place" (no numeric stop rule).
7. Sec. 6 text describes the same loop as: add the A-weighted power spectra of all 88 tones, compute entropy, change one pitch, accept if lower.

## 4. Unspecified or ambiguous (any implementation must choose)

- Search range: none is given. Fig. 9 (p. 10) shows an axis of about +-40 cents but that is the outcome, not a constraint.
- Whether A4 (k0) is held fixed or allowed to move. The loop says "one of the pitch differences"; nothing excludes A4. My inference: moving all keys together hardly changes the entropy (apart from the weighting), so the objective barely fixes the absolute pitch and an anchor must be chosen.
- Whether the sum is over dB values (Appendix, step ii: p_m = sum of L_m^(k), which can be negative before normalisation) or over linear power (Sec. 6: "add the A-weighted power spectra"). The two differ strongly.
- Value of I0, any noise floor or clipping of negative levels, FFT window, number of keys with usable data, how the first partial is found in step v (the paper says only that it is tuned to ET), treatment of weak bass fundamentals, random-number scheme (which key is chosen, uniform or not), iteration limit, run-to-run selection (the paper says there are many local minima; no recipe).
- Eq. 3 uses "proportional to" without stating the proportionality constant; f_1 identification (above).
- Unclear whether "pitch" of a key means its first partial or the nominal f0 in the plotted curves (Fig. 9). For a stiff string these differ by 600 log2(1+B) cents (about 0.9 cent at B = 1e-3, 8.7 cents at B = 1e-2).

## 5. Data, claims, strength of evidence

- Data: one aurally tuned upright piano, all keys recorded; the recording equipment and the piano are not described (p. 10, Sec. 6). A tuning chart from Railsback is reproduced in Fig. 1.
- Claim (Sec. 7, p. 11): the entropy minimum reproduces the overall stretch and "even the fluctuations ... are highly correlated" with the aural tuner's curve (Fig. 9), "especially in the bass and the treble".
- **Our measurement of Fig. 9** (from the vector drawing; tuner's keys 1-3 and 88 rebuilt from a clipped line): entropy minus tuner over 88 keys mean +1.0, rms 4.9 cents; A0-B2 +3.6 / 5.9, C3-C6 +0.7 / 2.6, C#6-C8 -1.6 / 6.1. The rebuilt points at B0 and C8 are outside the frame; without them the rms over 88 keys is 4.2. Neither curve is 0 at A4.
- No number is given: no correlation coefficient, no RMS deviation, no repeat statistics. Evidence is one figure of one run. The paper admits: results "similar but not reproducible" because of many local minima; the loudness measure (Eq. 10) gave "unreasonably stretched" bass; JND Gaussian smoothing did not help; summing subsets (octaves, fifths, fourths) "destabilizes" the method and drives pitches towards just intonation; simulated annealing untested.
- Strength: a proof of concept, weak statistically. Independent evaluation (Szwajcowski and Pilch 2020, see `szwajcowski2020.md`) found the method gave stretch but was rated worst by seven pianists, in their variant.

## 6. Testable claims for our benchmark

| Claim | Test | Agreement criterion (my proposal, not from the paper) |
|---|---|---|
| Entropy minimum over all 88 keys yields the stretch trend (bass flat, treble sharp) | Synthetic piano with known B(k) and ET-tuned f0; run on the full keyboard; compare with the 2:1 / 4:2 / 6:3 partial-coincidence curve computed from the true B | Same sign everywhere beyond +-2 octaves from A4; RMS gap to the 4:2 curve reported with spread over seeds |
| Fluctuations are reproducible, not noise | Repeat with 20 seeds, report the per-key spread | Paper itself says not reproducible; agreement = we also find large spread |
| Summing all keys is necessary; subsets drift to just intonation | Run octave-only and pitch-class-only sums; measure drift of intervals other than octaves from ET | Subset runs show larger interval deviations |
| A-weighted level works, loudness (sone) does not | Swap Eq. 9 for Eq. 10 | Bass stretch becomes larger than the partial-coincidence curve |
| Fluctuations follow an aural tuner | Needs an aurally tuned piano with recordings; the Iowa Steinway has no tuning record, so not testable (see README) | n/a |

## 7. Software and data availability

- No code and no data in the paper.
- The author and Christoph Wick released a GPL program, **Entropy Piano Tuner (EPT)**: https://gitlab.com/tp3/Entropy-Piano-Tuner (project description "Free Software for Piano Tuning", created 2015-05-18 per the GitLab API; default branch master; C++/Qt, built with qmake). Licence: the COPYRIGHT file reads "Copyright 2018 Haye Hinrichsen, Christoph Wick" under GNU GPL version 3 or later; `gpl_v3.md` is in the repository root. The user manual (v1.1.3, Nov 2015) calls it experimental open-source software; project site piano-tuner.org (not fetched). Verified by reading web pages; nothing was downloaded or run.
- **EPT differs substantially from the 2012 paper.** From `modules/algorithms/entropyminimizer/entropyminimizer.cpp` and `auditorypreprocessing.cpp` (read through a web fetch that summarises files; for constants re-read in the source see `docs/deviations.md`, ENT-08 to ENT-13 and ENT-18):
  - It starts from a computed stretch curve built from measured inharmonicity (partial 2:1 core at A3-A5, then blends of 4:2 and 2:1 above, 6:3 and 10:5 below), not from ET.
  - Each key has a tolerance band around the start value (reported: 30 cents at A0, 15 at A2, 5 at A4, 15 at A6, 30 at A7, cubic in between).
  - Moves are of two kinds: a single key by a binomial random offset (about -10..+10 cents), and a shift of a whole section of the keyboard by +-1 cent; A4 is never moved. Acceptance is still strict decrease. The run length is set by an "accuracy" parameter (50/100/150 steps or unlimited) rather than "until no change".
  - Preprocessing is much richer than the paper: spectra normalised, a partial-comb envelope using the measured B, a low-frequency cut, A-weighting with an extra +2 dB constant and reference intensity I0 = 1e-7, zeroing of levels below 0 dBA, extrapolation of B across the keyboard, synthesis of upper partials, and a frequency-dependent Gaussian smoothing (mollifier).
  - CHANGELOG (no entry names entropy explicitly): 1.2.0 (2017) moved algorithms into a plug-in library; 1.1.5 (2016) allowed deviations above a half tone.
  - Szwajcowski and Pilch cite EPT as "the original implementation" and report that it uses no window, a 10 Hz-10 kHz range and reference level 10^-7 (their footnote 4), consistent with them having read this code.
- Other implementations named by a third party: https://github.com/RobertBoganKang/piano_tuning (not read, licence unknown).

