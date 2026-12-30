# Tuovinen, Hu, Valimaki (2019), Toward automatic tuning of the piano (MAT + CRI)

Checked. Page numbers refer to the SMC 2019 proceedings pages (143-150); read in the Aalto repository reprint (cover sheet + 8 pages). Free copy: https://doi.org/10.5281/zenodo.3249293.

## 1. Reference and what was read

- Joonas Tuovinen, Jamin Hu, Vesa Valimaki, "Toward Automatic Tuning of the Piano", Proc. 16th Sound and Music Computing Conference (SMC 2019), Malaga, pp. 143-150. Open access, CC BY. No DOI in the PDF; a Zenodo record (3249293) and Aalto research portal entry exist (found by search, not opened).
- Full text read, with Eq. 6, 9-16 and Tables 1-4 checked on page images.
- The CRI process is by Tuovinen, Hu and Valimaki; Hodgkinson et al. (2009) is the source of the MAT estimator the paper uses.
- Tuovinen's master's thesis (Aalto 2019, "Signal Processing in a Semi-Automatic Piano Tuning System", core.ac.uk/download/190045424.pdf; working link in `missing-papers.md`) was read. It gives the order of tuning, the reference keys per key and the masking formulas the paper leaves out. `engine/cri.py` follows both (CRI-05). The rest of this note is about the paper alone.

## 2. The idea in five sentences

A motorised tuning machine is paired with a laptop that listens to each string. For every string, the computer must decide what pitch it should have. The Connected Reference Interval (CRI) process does this by tuning strings in a fixed order, starting at A4, and for each new string comparing it with already tuned strings that are an octave, fifth, fourth, third or sixth away, using the inharmonic partials that should coincide or beat at the equal-temperament rate. It solves for the one base frequency that makes those intervals beat as they should, on average, optionally weighting each partial pair by how audible the beat is. The result came within about 5 cents RMS of a professional tuner's tuning of the same Yamaha grand piano.

## 3. The method as specified

- Model (Eq. 2, p. 144): f_k = k f0 sqrt(1 + B k^2). B for a plain string (Eq. 3): pi^3 r^4 E / (8 T L). The units don't cancel (it gives a length); correct for a plain pinned string is pi^3 r^4 E / (4 T L^2).
- **MAT estimator** (Sec. 4.2, Fig. 4, pp. 144-145; the algorithm itself is from Hodgkinson et al. 2009):
  - From Eq. 2: f0 = f_m / (m sqrt(1 + B m^2)) (Eq. 4); and from two partials (verified algebraically and on the page image):
    **B = ((f_k m / k)^2 - f_m^2) / (k^2 f_m^2 - m^2 (f_k m / k)^2)** (Eq. 6).
  - Start from initial f0, B; "the original MAT algorithm suggested" searching a window around f0,init and 2 f0,init for the first two partials; Tuovinen et al. instead compute the expected first two partials from Eq. 2 with the initial f0 and B (a "slight improvement").
  - First B from partials 1 and 2 (Eq. 6) goes into an array; the median of that array gives two f0 estimates (Eq. 4), stored in an f0 array; the medians of both arrays are used in Eq. 2 to predict partial 3; "a smaller window" is used for it; repeat for further partials until a found partial's magnitude is below "a specified threshold". Final f0 and B are the medians.
  - **Window widths, magnitude threshold, FFT size, window function and peak interpolation are not given** in this paper.
- **CRI** (Sec. 5, pp. 145-147):
  - Order: A4 first, "tuned to a reference frequency"; then a reference octave F3-F4; then the keys above (F#4 to C8) and below (E3 to A0). Other strings of a unison are tuned about 1.5 cents from the first (p. 145).
  - Beat rate in cents between partial k of tone n and partial l of tone n+m (Eq. 9): 1200 log2(f_{l,n+m} / f_{k,n}). In inharmonic terms (Eq. 10): 1200 log2( l f0,n+m sqrt(1+B_{n+m} l^2) / (k f0,n sqrt(1+B_n k^2)) ) - c = 0, where c is the ET beat of the interval.
  - Table 1 and 2 (p. 146): ET deviation c of the first matching partials: octave 2:1 0; fifth 3:2 -1.96; fourth 4:3 +1.96; major sixth 5:3 +15.64; major third 5:4 +13.69 cents. Table 2 gives (c, k, l, m): octave up (0, 2, 1, +12), fifth up (-1.96, 3, 2, +7), fourth up (+1.96, 4, 3, +5), sixth up (+15.64, 5, 3, +9), third up (+13.69, 5, 4, +4) and the mirror-image "down" rows (signs of c and m flipped, k and l swapped). I verified these numbers: 700 - 1200 log2(3/2) = -1.955; 500 + 1200 log2(3/4) = +1.955; 900 + 1200 log2(3/5) = +15.64; 400 + 1200 log2(4/5) = +13.69.
  - Integer multiples of (k, l) give further matching partials (p. 146).
  - Solving for f0,n, assuming B_n is unchanged by tuning (Eq. 13-14): **f0,n = ( prod_i A_i / prod_i 2^(c_i/1200) )^(1/N)** with A_i = l_i f0,n+m_i sqrt(1 + B_{n+m_i} l_i^2) / ( k_i sqrt(1 + B_n k_i^2) ). That is the geometric mean over the intervals of the base frequency each interval alone would imply.
  - Eq. 11 as printed, sum_i [ log2(...) - C_i ] = 0 with C_i = 2^(c_i/1200) (Eq. 12), mixes a logarithm with a ratio and is dimensionally inconsistent; Eq. 13 is the consistent form (my reading).
  - **What CRI minimises:** the paper says it "optimizes the beating rates" between the string being tuned and already tuned ones. Eq. 11 sets the sum of the log-ratio errors (in octaves) to zero, which is the least-squares solution for f0,n of the sum of squared cent errors over the chosen partial pairs; weighted version Eq. 15: f0,n = ( prod A_i^{w_i} / prod 2^{c_i w_i/1200} )^(1/sum w_i), i.e. the weighted least-squares solution. "Least squares" is my deduction from the equations; the paper does not use the term.
  - Weights (Sec. 5.4, Eq. 16, p. 147): w_i = M_i / sum_n M_n, where M_i is the maximum magnitude of the beat produced by a partial pair after: (1) taking partial magnitudes from the MAT, (2) A-weighting, (3) masking using Schroeder's spreading function shifted down according to masker tonality (values not given), (4) discarding pairs below the masking threshold. Sum of weights per interval is one, "so the weight of each interval is the same". Fig. 6 shows weights for the octave E3-E4 (values 0.12-0.20). With weights, "too much weight was given to higher partials" and the stretch became excessive, so only the **first 15 partials** were used.
- Intervals used (Sec. 5.5, p. 149): without weights: F#4-C8 octaves only; E3-F#2 octaves, fifths and tenths (Fig. 7 shows fourths instead of fifths); F2-A0 octaves, fifths, tenths, seventeenths, double octaves and double octave plus third. With weights: octave and double octave. Reference octave tuned to the "Defebaugh F-F" temperament (no numbers given).

## 4. Unspecified or ambiguous (any implementation must choose)

- Value of the A4 reference frequency: the paper says only "a reference frequency"; in the accuracy test A4's first partial was set to the professional tuner's A4, whatever that was. 440 Hz is not stated.
- Window half-widths for the MAT search, shrinking rule, magnitude threshold, FFT length, window function, peak interpolation (no mention of parabolic or CSPE refinement here, whereas Hodgkinson et al. use CSPE or a quadratic fit and a 2^14-2^16-point window).
- Which pairs of partials feed the B array after partial 2 (Hodgkinson's Fig. 3 suggests all available pairs, up to K(K-1)/2 values; Tuovinen's text says only "the first B estimation" from partials 1 and 2 and then "new estimations").
- The tenths, seventeenths, double octaves and "double octave and a third" are used but not listed in Tables 1-2 (their k, l, c are implied but not tabulated); the Defebaugh temperament's cent values are not given.
- The masking model constants, how M_i is computed for beating partials of different strengths, and how "the sum of the weights for each interval is one" is reconciled with Eq. 16 (which normalises over all partial pairs).
- A-weighting: formula and constants not given.
- Which of the string unison strings is measured and how the 1.5-cent unison offset enters the estimates.
- The anchor: Eq. 13 needs the reference tone's f0 and B; their source (measurement or definition) for A4 is not stated.
- Internal inconsistencies: abstract gives 2.5 cents RMS for A0-G5 and 8.1 cents for G#5-C8, but Tables 3 and 4 split at E3 and at F#4, which they print as F#3 (3.2 / 1.3 / 6.3 / all 5.1 without weights; 3.3 / 1.4 / 7.6 / all 5.7 with weights); the text says the weighted result is 6.12 cents while Table 4 says 5.7; the conclusion says 5.1 "with specified partials" and 5.7 "without them" (that wording matches the tables: unweighted = specified first partials). Page 145 says the 2:1 octave puts "f0 of the lower tone ... two times the f0 of the higher one", which is reversed.

## 5. Data and results

- Data: recordings of all 88 single strings of a Yamaha grand made the day after a professional tuning; the CRI tuning was emulated by resampling the recorded tones (Sec. 5.5). The tuner's tuning is the reference.
- Results (Tables 3-4): RMS deviation from the tuner in cents.
  - Without weights, hand-picked intervals per region: A0-E3 3.2, reference octave 1.3, F#4-C8 6.3, all 5.1. The table prints F#3, but the text and Fig. 7 have F#4 (key 46), 43 keys. 6.3 doesn't fit the total (it gives 4.8); the thesis has 6.8, and the curves of Fig. 8 give 6.7.
  - With weights from the first 15 partials (octave and double octave): 3.3, 1.4, 7.6, all 5.7. The treble is worse, which the authors attribute to high inharmonicity, short decay and the tuner's own inconsistency.
- Strength: one piano, one tuner, no repeat tuner; the intervals were selected by looking at which gave the best agreement with that tuner (so the 5.1 is a tuned-to-the-test result); the semi-automatic device itself (motor, PID) was not evaluated numerically in this paper.

## 6. Testable claims for our benchmark

| Claim | Test | Agreement criterion (mine) |
|---|---|---|
| Eq. 6 recovers B from two partials | Synthetic noise-free partials | Machine precision |
| MAT with median trajectories yields f0 and B robustly | Synthetic piano with known B/f0, with noise and 3-string unisons | B within a few percent for bass notes; report failures for treble notes |
| CRI with the same recipe (octaves above F#4; octaves/fifths/tenths F#2-E3; richer set below) reproduces the intended tuning | Synthetic piano with known B where the "tuner" is the CRI oracle (`backend/evaluation/oracle_cri.py`) | RMS difference between engine CRI and oracle CRI small (a fraction of a cent for noise-free input) |
| Weighted CRI over-stretches unless limited to 15 partials | Weighted CRI with 15, 30, 50 partials | Stretch grows with partial count; agrees if monotone |
| CRI is about 5 cents RMS from a professional tuner | Cannot be tested without a tuned piano; Iowa has none | n/a |
| Frozen-B assumption (B does not change with tuning) | Detuned variants of the synthetic piano with fixed B | Deviation error from B change well below 0.1 cent |

## 7. Software and data availability

- None found. The paper contains no repository link; a Zenodo record exists for the paper only (listed file: the PDF; found by search, not opened). Hardware drawings and code for the Arduino/PID part are not published in the paper. Data: none published.
