# Plomp and Levelt (1965), Tonal consonance and critical bandwidth

Checked. Page numbers: J. Acoust. Soc. Am. pages 548-560 (read as a scan with OCR text, so equations and figure details were checked on page images).

## 1. Reference and what was read

- R. Plomp and W. J. M. Levelt, "Tonal consonance and critical bandwidth", J. Acoust. Soc. Am. 38(4), 548-560, 1965. DOI 10.1121/1.1909741 (verified via Crossref). Institute for Perception RVO-TNO, Soesterberg, Netherlands.
- Read: abstract, the review of theories, the experiment (Sec. II), the complex-tone discussion (Sec. III), the analysis of Bach and Dvorak chords, and the conclusions, on OCR text and page images (page 8 viewed in full). The historical review in Sec. I (pp. 549-552) was only skimmed. Its details are not verified.

## 2. The idea in five sentences

Two pure tones sound rough when they are close enough in frequency to beat but not so close that they sound as one; they sound smooth again when further apart than the "critical bandwidth" of the ear. The roughest spacing is about a quarter of a critical bandwidth, and the spacing counts as fully consonant at about one critical bandwidth. Because piano notes consist of many partials, the dissonance of two notes can be estimated by adding up the roughness of all pairs of partials. That explains why simple frequency ratios (octave, fifth) sound good: their partials coincide or are far apart rather than just a few Hz apart. The paper is a psychoacoustic measurement and an explanation, not a tuning algorithm.

## 3. What the paper specifies

- Experiment (Sec. II, pp. 552-554): two sine-wave oscillators through a loudspeaker, about 65 dB SPL near the ear (stated as 65 dB re 2e-4 dyn/cm^2, OCR garbled), each interval presented for about 4 s with 10-20 s pauses; 7-point scale consonant (7) to dissonant (1); mean (geometric) frequency of the interval 125, 250, 500, 1000 and 2000 Hz, different listener groups per frequency; 5 series of 12-14 interval widths in random order; young male adults with secondary education; numbers of subjects 19, 22, 18, 11, 18; those with test-retest correlation below 0.5 were removed, leaving 11, 10, 11, 10, 8 (p. 553).
- Results (Figs. 3-7, 8, 9, p. 553-555): curves of median consonance score versus frequency difference have a minimum at small differences and a broad maximum at larger ones. The frequency difference of greatest dissonance follows 0.25 of the critical bandwidth (Zwicker, Flottorp and Stevens 1957 curve) rather than a constant 30-40 Hz (von Helmholtz); smallest consonant intervals follow about 1.0 critical bandwidth (Fig. 9). "Maximal tonal dissonance is produced by intervals subtending 25% of the critical bandwidth ... maximal tonal consonance is reached for interval widths of 100%" (p. 555).
- Standard curve (Fig. 10, p. 555): consonance of two pure tones as a function of interval width in units of critical bandwidth, drawn from all data, with the small-width part extended from Figs. 1-2; scale arbitrary, linear map to 0..1.
- Complex tones (Sec. III): "total dissonance ... equal to the sum of the dissonances of each pair of adjacent partials" using Fig. 10; computed for 6 harmonics (Figs. 11, 12) (p. 555; the paper calls this assumption "rather speculative"). Fig. 11-12 show dissonance versus interval width and versus frequency for a few ratios.
- Music analysis (Sec. IV, Figs. 13-15): interval distributions for Bach's trio sonata (organ, no. 3) and Dvorak's string quartet op. 51 (Romanze) as a function of the lowest-tone frequency and number of harmonics; minimum density at about a quarter of the critical bandwidth.
- **No analytic formula is given** for the curve or for the critical bandwidth; the numbers come from graphs (Fig. 10, and the Zwicker curve cited). Any formula in our code (for example the Sethares exponential fit or CB = 1.72 f^0.65 of Hutchinson and Knopoff) is from later literature, not from this paper.

## 4. Unspecified

- Fig. 10 has no table; to implement it one must digitise the figure or choose a parametric fit (Sethares 1993/1998; Vassilakis 2001 is another) and say so.
- Amplitude dependence: the experiment used one level (65 dB) and equal amplitudes; the paper does not tell how to combine partial amplitudes. Sethares-type models add an amplitude factor that is not in this paper.
- How "adjacent partials" are defined when more than two partials fall in one critical band; how to extend from 6 to 30 partials.
- Whether the curve holds for slowly decaying partials or for notes sounding at different loudness.

## 5. Data and evidence

- 5 mean frequencies, 8-11 retained listeners each; consistent, replicated shape, explicitly "approximately identical" across frequency on a log axis. Good evidence for pure tones; the complex-tone model is an illustration (computed curves compared with musical practice, no listener data).
- The piano-specific case applies the model to piano octaves: [giordano2015.md](giordano2015.md).

## 6. Testable claims for our benchmark

| Claim | Test | Agreement criterion (mine) |
|---|---|---|
| Summed pair dissonance of two complex tones has local minima at simple ratios | Compute the model (chosen parametrisation) for synthetic inharmonic tones | Minimum near 2:1 stretched by a few cents rather than at exact ET octave when B > 0 |
| The stretch that minimises octave dissonance grows with B | Sweep B, find optimum octave size | Monotone increase; size of the same order as the 2:1 or 4:2 partial-coincidence stretch (see README, "The 2:1 octave condition") |
| Maximum roughness at 25% critical bandwidth | Check the chosen curve's peak position | Peak at 0.2-0.3 CB |

These test our model, not the paper's experiment.

## 7. Software and data

- None; the data are in figures only.
