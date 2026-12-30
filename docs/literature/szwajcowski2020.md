# Szwajcowski and Pilch (2020), Spectral entropy minimisation tuning (SEMT)

Checked. Page numbers refer to the Applied Acoustics article (pp. 1-8): https://doi.org/10.1016/j.apacoust.2020.107359.

## 1. Reference and what was read

- Adam Szwajcowski, Adam Pilch, "Optimization of piano tuning by means of spectral entropy minimization", Applied Acoustics 166 (2020), article 107359. DOI 10.1016/j.apacoust.2020.107359 (verified via Crossref and the PDF). AGH University of Science and Technology, Krakow. Received 3 Jan 2020, accepted 1 Apr 2020.
- Full text read, including Table 1, Table 2 (both checked on page images because minus signs were lost in the text layer) and Figs. 5-9.

## 2. The idea in five sentences

The authors redo Hinrichsen's entropy tuning, but change two things: they sum spectra only within a "pitch class" (all A's, all C's, ...), so that only octave-related notes are made to coincide, and they replace the random Monte Carlo search by particle swarm optimisation with repeats until three results agree. The aim is a repeatable result that can be compared with other tunings. They apply it to samples of one upright piano (Kawai K18 sample library) and compare it with the aural tuning of the sampled piano, with plain equal temperament (base-frequency tuning) and with an autocorrelation-based pitch tuning. The entropy method does produce octave stretch and gets the lowest entropy by construction. But seven pianists playing a digital piano loaded with the four tunings rated the entropy tuning clearly worst, and plain ET best.

## 3. The method as specified

All equation and table numbers are from the paper.

- Notation: base-frequency tuning (BFT) = ET by first partial, Eq. 3 (p. 2): p(m+k) = p(m) 2^(k/12). Deviations of all methods are expressed relative to BFT in cents (Sec. 4.1, p. 3).
- BFT: first-partial peak found in the spectrum with a Blackman window and three-point parabolic interpolation, which the authors say gives roughly a fivefold gain in precision (Sec. 3.1, pp. 2-3, ref. [16]). For A0 and C1 the second partial is used, assuming it is exactly twice the base frequency (p. 3).
- ACT (autocorrelation tuning) (Sec. 3.2): lag of the autocorrelation maximum, oversampled for +-1 cent; used up to the fourth octave; BFT above.
- **Log-binned spectra (LBS)** (Sec. 4.2, pp. 3-4): Hann window (Hinrichsen used none, footnote 1), spectrum normalised by signal length, bands one cent wide with centres 25 x 2^(m/1200) Hz, m = 0..10165 (about 25 Hz to 8870 Hz), and energy per band I_n,m = sum |S_n[k]|^2 over FFT bins falling into band m (Eq. 4). Padded with 100 zeros each side so that shifts of +-100 cents are circular shifts. The range runs from the first partial of A0 to the second partial of C8. Original implementation was 10 Hz-10 kHz (footnote 2).
- Gaussian smoothing: LBS convolved with a Gaussian window "of 35 cents width and 5 cents standard deviation" (footnote 3; justified by 2-16 cent partial mismatch in ET). Not in the original.
- Notes are grouped into arrays by pitch class: the 10400 x 8 array for A and C keys, 10400 x 7 for D# and F# (the library has only every third key: A, C, D#, F#).
- **Objective function** (Sec. 4.3, p. 4): (1) load LBS of the chosen notes, (2) shift each by its trial deviation in cents, (3) sum the spectra, (4) take 10 log10 (Eq. 6) relative to a reference level of 10^-12 (the original implementation used 10^-7; footnote 4; the minus signs are missing in the PDF's text layer) and apply an A frequency weighting, (5) remove negative elements (set probability zero), (6) normalise the sum to 1, (7) Shannon entropy (Eq. 5, base 2) divided by log of the spectrum length (10400). The paper does not give the A-weighting formula it used.
- **Optimiser** (Sec. 4.4-4.6, pp. 4-5): MATLAB particle swarm (Yarpiz), 30 particles, stop when there is no improvement for 30 iterations, arguments rounded to integer cents. Octave 4 is fixed to 0 deviation. Because the first run gave "unrealistic" tunings and A7, C8 are noisy, the highest two notes are excluded and set from partial analysis (+15 and +28 cents from BFT, p. 5). The optimisation is repeated until three results agree within 2 cents at every note; the one with lowest entropy is taken. Each of the four sets was run three times and always returned the same result (p. 5).

### Table 1 (p. 5): search limits per octave (cents from BFT), verified on the page image

| octave | lower | upper |
|---|---|---|
| 0 | -100 | -20 |
| 1 | -60 | -10 |
| 2 | -40 | 0 |
| 3 | -20 | 10 |
| 4 | 0 | 0 |
| 5 | -10 | 20 |
| 6 | 0 | 40 |
| 7 | 10 | 60 |

Purpose (Sec. 4.6, p. 4): after the first PSO runs were inconsistent, "searching range was decreased to more reasonable size to avoid very unrealistic deviations"; the limits are chosen **for the instrument used** (a small upright with high inharmonicity), "slightly excessive for what was expected". The authors stress that universal limits are hard to define. The octave numbers are scientific-pitch octaves (columns of Table 2 and the axis labels of Fig. 5 are A0..A7, C1..C8, D#1..D#7, F#1..F#7); the paper does not say how octave 4 is delimited, but with C-based octave naming octave 4 is C4-B4.

### Table 2 (p. 6): final deviations from BFT (cents) and normalised entropy

This is the tuning their entropy method calculated. The tuner's own tuning (AT) is only drawn, in Fig. 6.

| set | oct 0 | 1 | 2 | 3 | 4 | 5 | 6 | 7 | H |
|---|---|---|---|---|---|---|---|---|---|
| C | - | -57 | -27 | -11 | 0 | 4 | 14 | 22 | 0.837652 |
| D# | - | -38 | -32 | -11 | 0 | 11 | 18 | 23 | 0.836377 |
| F# | - | -39 | -19 | -1 | 0 | 5 | 12 | 26 | 0.813056 |
| A | -82 | -22 | -21 | -8 | 0 | 10 | 10 | - | 0.838036 |

## 4. Unspecified or ambiguous

- A-weighting formula and its +2 dB constant; the dB reference quantity (the spectrum is normalised by length, so what 10^-12 refers to is unclear); the channel; how much of each sample. Our choices and how much they matter: ENT-20 and ENT-21 in `docs/deviations.md`.
- How the 100-zero padding and the stated 10400 length add up: 10166 bins + 200 = 10366, not 10400 (my arithmetic; maybe 10400 is a round number).
- "Normalised to the signal length" (not the window); whether the LBS of the notes are scaled to equal loudness (not said; different notes may have different power).
- Octave boundaries for notes between C and B (see Table 1 note above); how the reference octave 4 notes outside the A, C, D#, F# set would be handled.
- PSO settings other than particle number and stall rule (inertia, social weights, bounds handling).
- For the subjective test: the compensation of the SFZ "tune" values, listening level, and what notes the pianists played are not controlled.

## 5. Data and results

- Data: Kawai K18 upright piano SFZ samples, mezzo-forte layer, every third key (A, C, D#, F#) across the keyboard (pp. 2); samples recorded after fresh aural tuning, so the aural-tuning curve is available (drawn in Fig. 6, no values printed). The library is free (reference [12]); missing notes assumed to be 100 cents away.
- Objective: Railsback-style curves (Fig. 6), average normalised spectral entropy for BFT, AT, ACT, SEMT (Fig. 7): SEMT lowest, BFT highest, AT and ACT similar. Entropy of aural tuning was close to the optimum, taken by the authors as evidence that entropy correlates with subjective quality.
- Lowest entropy (Table 2) minus the tuner (Fig. 6, read to about 1 cent): 27 keys, mean +1.6, rms 12.5 cents. The text says A7 and C8 were set to +15 and +28; the figure shows about +12 and +27. Fig. 6 also redraws Railsback's average key by key: it agrees within 1 cent with our reading of the 1943 graph on 28 keys.
- From the seven scores of Table 3 (ours, 95% t intervals): BFT 50 to 91, AT 43 to 89, ACT 45 to 79, SEMT 3 to 48; BFT minus AT +4.9, -25 to 34 (standard deviation 32).
- Subjective: MUSHRA-like test, 7 pianists, about 20 minutes each, tunings A-D hidden (Table 3). Mean scores (0-100): ACT 62.3, SEMT 25.4, BFT 70.7, AT 65.9; standard deviations 18.3, 23.9, 21.8, 24.7. SEMT's difference to the others significant at 95% confidence. Six of seven rated SEMT worst; complaints were about the third and fourth octave. The authors suggest weighting by how much each key is used, adding masking, or using more advanced psychoacoustics.
- Strength: a small test. Seven listeners, one upright piano, sample-based rather than a real instrument tuned the three ways; tunings were applied by detuning samples, not by tuning the piano. The conclusion (do not use SEMT in its current state) is supported only by that small test.

## 6. Testable claims for our benchmark

| Claim | Test | Agreement criterion (mine) |
|---|---|---|
| Pitch-class-only entropy minimisation gives octave stretch of the Table 2 size for high-B uprights | Synthetic upright-like B(k) (B reaching 1e-2 in the treble) for A, C, D#, F# sets | Same sign and monotone growth; magnitude within about 10 cents of Table 2 for outer octaves |
| PSO with "three agreeing runs" is repeatable | Repeat 10 times; max difference at any key | <= 2 cents after the selection rule; much larger without it |
| Plain Monte Carlo (Hinrichsen) is not repeatable, PSO is | Compare spread of Monte Carlo and DE/PSO final curves | Monte Carlo spread >> PSO spread |
| Entropy is lowest for SEMT, highest for BFT, aural tuning close to SEMT | Needs an aurally tuned piano; with synthetic pianos use the true-B partial-coincidence curve as "aural" stand-in | Ordering BFT > partial-coincidence curve > SEMT in entropy |
| Per-octave limits are tied to the instrument | Run with and without Table 1 limits on a low-B grand-like synthetic piano | Without limits the optimiser leaves the plausible range more often |
| Listener claim (SEMT worst) | Not reproducible without listeners | n/a |

## 7. Software and data availability

- No code in the paper. Their optimiser is the third-party MATLAB PSO by Yarpiz (https://yarpiz.com/50/ypea102-particle-swarm-optimization, cited, not fetched). Crossref lists no supplementary-material field for the article; the PDF mentions "Supplementary data ... online" (Appendix A) at the DOI page, which is only the line "Data will be made available on request".
- Data: the K18 sample library is public (Rudi F.; reference [12], now at https://archive.org/details/K18UprightPiano, CC BY 4.0). It's one of the pianos in the app; what our version does on it is ENT-21 in `docs/deviations.md`.
