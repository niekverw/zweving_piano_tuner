# Hodgkinson, Wang, Timoney, Lazzarini (2009), Median-adjustive trajectories (MAT)

Checked.

## 1. Reference and what was read

- Matthieu Hodgkinson, Jian Wang, Joseph Timoney, Victor Lazzarini, "Handling inharmonic series with median-adjustive trajectories", Proc. 12th Int. Conf. on Digital Audio Effects (DAFx-09), Como, Italy, 1-4 Sept 2009, pp. 1-7. PDF: https://mural.maynoothuniversity.ie/id/eprint/2338/1/MH_Inharmonic_Series_paper_94.pdf (CC BY-NC-SA) and https://www.dafx.de/paper-archive/2009/papers/paper_94.pdf. (The DAFx archive page lists only three authors; the PDF and the Maynooth record list four.)
- Text read in a web copy (pages 1-7, equations checked on the extracted text only; Eq. 8 is garbled there, so I re-derived it).

## 2. The idea in five sentences

Any two partials of a stiff string, if their numbers are known, give B directly by algebra. The first two partials are hardly displaced by inharmonicity, so they can be found in narrow windows around the equal-tempered pitch. From them B and f0 follow; the median of all estimates so far predicts where the next partial must be, a tiny window is searched there, and the new partial refines the median. The process continues until the peaks fall below a noise threshold. It is faster and, in their test, about twice as accurate as PFD.

## 3. The method as specified

- Model Eq. 1: f_k = k f0 sqrt(1 + B k^2).
- Two-partial formulas: f0 = f_m / (m sqrt(1 + B m^2)) (Eq. 6) and B = ((f_k m/k)^2 - f_m^2) / (k^2 f_m^2 - m^2 (f_k m/k)^2) (Eq. 8, identical to Tuovinen's Eq. 6; checked symbolically: numerator = m^2 f0^2 B (k^2 - m^2), denominator = m^2 f0^2 (k^2 - m^2)).
- Steps (Sec. 2.2, Fig. 3, p. 2-3): detect the two most prominent peaks in "narrow peak-detection frequency band(s)" centred at f0,ET and 2 f0,ET (user-supplied ET frequency); Eq. 8 gives B1; Eq. 6 with each of the two partials gives two f0 estimates; the medians of both arrays go into Eq. 1 to predict partial 3; peak search in a window around the prediction; new B estimates from the new partial combined with earlier ones (potentially (K^2 - K)/2 estimates, Eq. 9); medians updated; continue.
- Stopping: a newly detected peak must exceed the **average of the magnitude spectrum** ("empirically determined", Fig. 5, p. 3).
- Frequency refinement (Sec. 2.3): window size at least 2^14 samples at 44.1 kHz, 2^15 or 2^16 for piano to separate parallel string series; parabolic (quadratic) fit through three bins, or Complex Spectral Phase Evolution (CSPE) using a second transform of the one-sample-shifted signal (Eq. 11-19); CSPE error RMS about 1e-9 at a quarter of the sample rate, worse at the frequency extremes but still about 100x better than the quadratic fit at 20 Hz (Fig. 7).
- Peak-detection bands: "4 analysis bins across" in the Steinway F1 example (printed as F2, but 43.46 Hz is F1), about a sixteenth of f0 and a twelfth of the PFD band (Fig. 8).

## 4. Unspecified

- Exact initial band half-width in Hz; shrinking rule for later partials ("narrow", no formula); how many B estimates enter the median (all pairs, or only pairs with partial 1/2) (Eq. 9 says "potential"); handling of parallel series: the method returns one of the strings' estimates, unpredictably (Sec. 4); no stopping beyond the average-spectrum threshold; no valid range of B.

## 5. Data and results

- Comparison with PFD on 16 fortissimo Steinway grand tones C#1 to C#6 (printed as C#3 to C#7, but the frequencies given, 34.6 and 1,108.7 Hz, are C#1 and C#6, and only that range has 16 notes) in major thirds, from the University of Iowa Musical Instrument Samples (reference [7] is theremin.music.uiowa.edu/MIS.piano.html), mono 44.1 kHz; first 0.3 s discarded; 2^14-sample window; CSPE for both; four repeats (64 runs). Table 1: run time PFD 2.48 s versus MAT 0.719 s (3.4x); RMS error 0.001067 versus 0.00049268 (2.2x). The paper does not say against what reference the "RMS error" is measured; it avoids a visual (manual) reference and instead synthesises test tones from the estimates and re-estimates them (Sec. 3).
- Strength: one piano, 16 notes, a self-made error metric; results plausible but not independent.

## 6. Testable claims

| Claim | Test | Criterion (mine) |
|---|---|---|
| MAT recovers B and f0 on synthetic stiff-string tones | Synthetic piano | Error of B within a few percent for bass notes |
| MAT is about twice as accurate and 3x faster than PFD on Iowa Steinway C#1-C#6 | Run PFD and MAT on the same Iowa notes with the same window and a synthetic re-test (same protocol) | MAT/PFD error ratio between 1.5 and 3 |
| Narrow bands protect against longitudinal peaks | Add spurious peaks | MAT less affected |
| CSPE refinement beats quadratic fit, increasingly at low f | Pure-tone test | Same ordering |

## 7. Software and data availability

- No code or data link in the paper. The authors used a Matlab implementation. A later version, [MAT.m](https://github.com/saintmatthieu/median-adjustive_trajectories), is on an account in the first author's name (no license; not run). Data: the Iowa samples are public (University of Iowa MIS).
