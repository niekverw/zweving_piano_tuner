# Further literature: what exists, where to get it, what was read

Search done, and later extended (section 19, and a search for work on preference, unisons, false beats, stiffness and humidity). Categories: tuning-curve methods (a), better pitch/B measurement (b), ground truth (c), results that challenge our assumptions (d). Links only, no PDFs. Used since then: items 1 (MB-01), 2 (MB-06), 3 (REF-01), 4 (CRI-05) and 10 (ENT-18).

## Verification labels

- **Full text read**: I read the actual paper (or most of it).
- **Partly read**: I read the abstract, introduction, method overview, results summary or reference list, not every section.
- **Abstract only**: abstract or publisher/search summary.
- **Listing only**: confirmed to exist (Crossref record, or cited by a paper I read); content not seen.
- DOIs marked "(Crossref)" were returned by the Crossref API for the exact title/authors; the others come from the paper's own page.
- "Free" means legally free to read at the link given.

## Listening-test evidence about preferred stretch

- Martin & Ward 1961: see [martin1961.md](martin1961.md). Stretched over equal temperament, 63.5%; by ear against the average curve 53 to 47, not significant. Szwajcowski and Pilch (2020) found no advantage of stretch with seven pianists ([szwajcowski2020.md](szwajcowski2020.md)).
- Shah & Välimäki 2020 (full text read, free): 16 listeners, high piano tones only. Best-rated octave: the one where partial 1 of the upper note matches partial 2 of the lower note (score 75.0 of 100), above the professional tuner's octave (68.7), geometric mean (65.9), partial 2 vs 4 (61.6) and partial 3 vs 6 anchor (39.2). Listeners did not always prefer the professional tuning. They conclude Railsback-curve comparison is an unreliable way to judge tunings.
- Jaatinen & Pätynen 2022: see [jaatinen2022.md](jaatinen2022.md).
- Hinrichsen's entropy method: the only validation I found is his own comparison with an aural tuner's curve. I found no blind listening comparison of the Entropy Piano Tuner against professionals.
- Anecdotal only (forum/mailing-list posts, listing only): Piano Technicians Guild blind contests in 1997 and 2003 between electronic-device and aural tunings were close, 55% favoured the electronic tuning in 1997. Treat as colour, not evidence.

## Ranked table

| # | Item | Cat | Priority | Free text? | Code/data | Effort to use | Verified |
|---|------|-----|----------|-----------|-----------|---------------|----------|
| 1 | Rigaud, David, Daudet 2013, JASA 133:3107 | a,b,c | Must read | Yes (author's copy) | No code; used Iowa, RWC, MAPS pianos | Medium | Full text read |
| 2 | Shah & Välimäki 2020, Appl. Sci. 10:1983 | c,d | Must read | Yes (CC BY) | Listening-test audio on Aalto site | Low-medium | Full text read |
| 3 | Jaatinen & Pätynen 2022: [jaatinen2022.md](jaatinen2022.md) | c,d | Must read | Yes | None stated | Low | Full text read |
| 4 | Tuovinen MSc thesis 2019 (Aalto) | a,b,c | Must read | Yes | No | Low (reading) | Full text read |
| 5 | Hahn & Röbel 2013, SMC | b | Must read | Yes (CC BY 4.0) | No code seen | Medium | Partly read |
| 6 | Giordano 2015: [giordano2015.md](giordano2015.md) | a,d | Useful | Yes (CC BY) | No | Medium | Full text read |
| 7 | Lattard 1993: [lattard1993.md](lattard1993.md) | a | Useful | No (paywall) | No | Medium | Full text read |
| 8 | Carpenter patents US6613971, US7268286 (Veritune); Sanderson US5285711 | a | Useful | Yes (Google Patents; expired) | Text only | Medium | Abstract + algorithm summary |
| 9 | pianotunah (open-source tuner, CC0) | a | Useful | Yes | Go code, CC0 | Low | README read |
| 10 | Entropy Piano Tuner (software + manual) | a,c | Useful | Manual free | GPL code mirror | Low-medium | Listing only |
| 11 | Dixon, Mauch, Tidhar 2012, JASA 131:878 | b | Useful | Yes (author preprint) | No | Medium | Abstract only |
| 12 | Madsen & Oxenham 2024, Commun. Psychol. | d | Useful | Yes (open access) | See paper | Low | Full text read |
| 13 | Capleton 2004; Weinreich 1977; Conklin 1999 | b,d | Useful | No (Weinreich's lecture: yes) | No | Reading | Capleton, Weinreich and his lecture: full text read; Conklin: abstract only |
| 14 | Rigaud et al. 2013 WASPAA; Rigaud 2011 DAFx | a,b | Useful | DAFx: yes (HAL/DAFx) | No | Medium | Listing / abstract |
| 15 | Henderson & Schettler 2022, Bridges | a | Background | Yes | No | Low | Abstract only |
| 16 | Miljkovic et al. 2025, JASA (phantom partials) and Appl. Sci. 15:8293 (MuPI) | b | Background | MDPI yes | MuPI on GitHub | Low | Abstract + page read |
| 17 | Jaatinen 2019 / 2021; Hubbard 2021; de Cheveigné preprint | d | Background | Partly | None | Reading | 2019: full text read; rest listing/abstract |
| 18 | Galembo & Askenfelt 1999; Fletcher 1964; Young 1952; Schuck & Young 1943; Rasch & Heetvelt 1985 | b,c | Background | Fletcher: yes | No | Reading | Fletcher, Young, Schuck & Young: full text read; rest abstract only |
| 19 | [Kirk 1959](kirk1959.md); [Young 1949](young1949.md) | d | Useful | No | No | Reading | Full text read |

## Per-paper notes

### 1. Rigaud, David, Daudet (2013) - parametric model of inharmonicity and tuning
- Reference: F. Rigaud, B. David, L. Daudet, "A parametric model and estimation techniques for the inharmonicity and tuning of the piano", J. Acoust. Soc. Am. 133(5), 3107-3118. DOI 10.1121/1.4799806 (Crossref). The BibTeX on soundsoftware prints pages 3017-3118; that is a typo.
- Free full text: https://www.institut-langevin.espci.fr/IMG/pdf/2013_a_parametric_model_and_estimation_techniques_for_the_inharmonicity_and_tuning_of_the_piano.pdf (authors' lab; refused the connection) or the author's copy on SlideShare ([rigaud2013.md](rigaud2013.md)). Earlier DAFx-11 version, "A Parametric Model of Piano Tuning" (pp. 393-399): https://dafx.de/paper-archive/details/BMnL7U-ZvEJmUDGh4yeqUg and HAL hal-00727395 (listing only).
- Contribution: B along the keyboard is modelled with a small number of parameters (a bass term fitted per piano plus a treble term fixed for all), and the tuning is modelled with a small set of parameters that describe the "octave type" the tuner chooses along the compass. It fits both from isolated notes or known chords and can output a proposed tuning curve for an out-of-tune piano, using a mean octave-type curve averaged over three pianos assumed well tuned.
- Verified: full text read, not the supplement; comparison with our code in [rigaud2013.md](rigaud2013.md). Data: Iowa grand, RWC (3 grands), MAPS (links in the paper).
- Use: (a) a parametric tuning curve to compare against ours; (b) a smooth B(m) fit to reject outlier B measurements and to fill notes that cannot be measured; (c) the "octave type" parameterisation gives a way to describe our own and a tuner's curve in 3-4 numbers. Work: medium (nonlinear least squares over B(m) and tuning parameters).
- Note it explicitly says the result depends on the tuner's choices ("not necessarily the same for different tuners"), which argues for treating any single curve as one valid answer, not the truth.

### 2. Shah & Välimäki (2020) - tuning of high piano tones
- S. Shah, V. Välimäki, "Automatic Tuning of High Piano Tones", Applied Sciences 10(6), 1983. DOI 10.3390/app10061983. Free (CC BY): https://www.mdpi.com/2076-3417/10/6/1983
- Contribution: a listening test on a Yamaha Disklavier (tuned by a professional) compares four octave rules for the top register; matching partial 1 of the upper note to partial 2 of the lower note wins. A beat analysis explains this, and the paper shows two Railsback-curve comparisons that disagree with each other, so Railsback-curve distance is a poor yardstick.
- Verified: full text read. 17 people were invited and one was left out; all had a background in acoustics or audio. The tones were F6 to D7, eight octaves of one piano, retuned by resampling. The 2:1 rule did not win in every octave: D6-D7 and A5-A6 deviated. Audio files are said to be on the Aalto research site (research.spa.aalto.fi); no code or data statement.
- Use (c, d): this is the only listening-test result I found that targets exactly our top-octave question (our 2:1-type "first partial" rule vs entropy/CRI there). It also warns against our benchmark scoring by distance to a Railsback or a tuner's curve. Work: low to add the m1 rule as a method and the beat-rate error as a metric.

### 4. Tuovinen MSc thesis (2019)
- J. Tuovinen, "Signal Processing in a Semi-Automatic Piano Tuning System", Aalto University, 18 Feb 2019 (supervisor V. Välimäki). Free: https://aaltodoc.aalto.fi/items/c89ddbc0-6b79-46ad-953f-15305420acf4 (PDF content: https://aaltodoc.aalto.fi/server/api/core/bitstreams/f50ed2bb-71e9-46bc-b41e-326917f9ad03/content).
- Contribution: describes PFD and MAT, compares them on a Yamaha grand, and develops and tests CRI tuning against a professional tuner. It also covers tuning each string unison by maximising decay time (double-decay effect).
- Verified: read. Section 6.1: on the recorded tones MAT had average RMS partial-frequency error 1.95 cents (range 0.001-12) against 3.29 cents for PFD (0.25-14.95), MAT was faster (0.18 s vs 0.27 s average), and PFD could not give estimates beyond key index 62. Abstract: CRI tuning differs from the professional tuner by 2.5 cents (A0-G#5) and 8.1 cents above. Chapter 6 also reports 5.1 cents overall RMS without weights and 6.1 with.
- Use (b, c): direct evidence that our PFD-first pipeline is the weaker estimator on high keys; benchmark B-estimator accuracy against this (same metric: RMS cents of predicted partials vs spectrum peaks). The test uses one string per unison of one piano only, so generalise cautiously. Work: low.

### 5. Hahn & Röbel (2013) - joint f0 and B estimation
- H. Hahn, A. Röbel, "Joint f0 and inharmonicity estimation using second order optimization", Proc. SMC 2013, Stockholm. DOI 10.5281/zenodo.850293; free PDF (CC BY 4.0): https://zenodo.org/record/850293
- Contribution: iterates peak selection and a nonlinear (second-order) joint fit of f0 and B. It claims to beat inharmonic comb filtering (Galembo & Askenfelt) and MAT and to match the NMF method of Rigaud et al. Tested on synthetic tones and RWC and IRCAM piano recordings.
- Verified: partly read (abstract, previous-methods section, evaluation text). Average relative B error stated as below 0.1%. I did not check the algorithm details; no code seen.
- Use (b): a candidate replacement or cross-check for our PFD/NMF B. The paper also introduces an adapted keyboard-wide B ("tessitura") model, used to evaluate the methods on piano sounds. Work: medium.

### 8. Patents (all expired; text on Google Patents)
- US 6,613,971 B1 (granted 2003) and US 7,268,286 B2 (granted 2007), D. J. Carpenter, "Electronic tuning system and methods of using same", assignee Veritune. https://patents.google.com/patent/US6613971B1/en and https://patents.google.com/patent/US7268286B2/en. Measure several partials of a reference note, build an inharmonicity matrix, estimate B for unmeasured notes from neighbours, set A4, tune a temperament octave, apply a table of weighted octave stretches, then iteratively smooth interval widths, recomputing after each note.
- US 5,285,711 (1994), A. E. Sanderson, "Method and apparatus for tuning musical instruments": measure B at three notes (for example F3, A4, C6), interpolate among nine predefined tuning curves. https://patents.google.com/patent/US5285711A/en
- Verified: abstract and algorithm summary from the first 100,000 characters of each patent page. Claims not read. A newer US 10,475,428 (listing only) is said to minimise low-frequency beating of the four main intervals.
- Use (a): documented, expired, complete recipes of commercial practice: "octave-weighted table plus smoothing". Useful as a baseline that is closer to what real tuners and devices do. Work: medium. Check current legal status before copying wording; implementing a described method is a separate matter from the text.

### 9. pianotunah (open-source)
- https://github.com/riborg/pianotunah (CC0 licence, Go). A browser piano tuner whose README documents the method: B by least squares on (f_n/n)^2 against n^2, an octave type p:q (from 2:1 to 8:4) per register, a Railsback-style curve with extra stretch at the ends, a temperament octave A3-A4 laid first, smoothing over plus or minus 3 keys outside it, and blending to 2:1 above C6. It is not peer reviewed.
- Verified: README read; code not read.
- Use (a): a ready, readable reference implementation of the "octave type per register" method. Work: low (port the formulas).

### 10. Entropy Piano Tuner
- Software by C. Wick and H. Hinrichsen, University of Würzburg, project site piano-tuner.org; manual (v1.1.3): http://download.piano-tuner.org/Resources/Public/Documentation/manual_en.pdf. A GitHub mirror exists (levush/Entropy-Piano-Tuner, 49 stars, licence field not detected) and a Julia reimplementation (EdoAlvarezR/piano-tuning2019); press describes it as open source under GPL3.
- Hinrichsen's follow-up papers: I found none on piano tuning after the 2012 paper. The nearest are "Revising the musical equal temperament", RBEF 38 (2016), DOI 10.1590/S1806-11173812105, arXiv 1508.02292 (abstract read; it uses entropy to argue for a slightly wider semitone ratio; a claim to treat with caution).
- Use (a, c): the manual states its entropy tuner treats octaves as any other interval and will tolerate beating octaves; the published code gives an independent reference implementation for our entropy method. Work: low-medium. Verified: listing and search summaries only.

### 11. Dixon, Mauch, Tidhar (2012)
- S. Dixon, M. Mauch, D. Tidhar, "Estimation of harpsichord inharmonicity and temperament from musical recordings", J. Acoust. Soc. Am. 131(1), 878-887. DOI 10.1121/1.3651238 (Crossref). Free preprint: https://webspace.eecs.qmul.ac.uk/s.e.dixon/pub/2012/Dixon-Tidhar-Mauch-JASA2012-preprint.pdf
- Contribution: estimates B and temperament from ordinary recordings, with overlapping notes, and classifies six temperaments at 96 percent. Abstract only. Use (b): if we ever want to measure a piano from music playing rather than isolated notes. Work: medium-high.

### 12. Madsen & Oxenham (2024)
- S. Madsen, A. Oxenham, "Mistuning perception in music is asymmetric and relies on both beats and inharmonicity", Communications Psychology (2024). DOI 10.1038/s44271-024-00141-1. Free: https://www.nature.com/articles/s44271-024-00141-1.pdf
- Contribution: seven experiments (up to 160 listeners each) show both beating and inharmonicity cues contribute to mistuning detection, with large differences between listeners. Full text read: online, 28 to 160 listeners per experiment, short two-part excerpts by Bach, mistuning of 30 or 50 cents; compressed intervals are noticed more easily than stretched ones (fifths, not sixths); training improves detection but not the weight of each cue. Use (d): a reason not to model only beat rates; any perceptual objective should have both cues. Work: low (read).

### 13. Strings and unisons (measurement issues)
- B. Capleton, "False beats in coupled piano string unisons", J. Acoust. Soc. Am. 115(2), 885-892 (2004), DOI 10.1121/1.1636461 (Crossref); also his book, Theory and Practice of Piano Tuning (2007), cited by Rigaud.
- G. Weinreich, "Coupled piano strings", J. Acoust. Soc. Am. 62(6), 1474-1484 (1977), DOI 10.1121/1.381677 (Crossref).
- H. A. Conklin Jr., "Generation of partials due to nonlinear mixing in a stringed instrument", J. Acoust. Soc. Am. 105, 536-545 (1999), DOI 10.1121/1.424589 (Crossref). Conklin 1996 Part III (strings and scale design), J. Acoust. Soc. Am. 100, 1286-1298, DOI 10.1121/1.416017 (Crossref).
- Weinreich, the paper and his lecture: [weinreich1977.md](weinreich1977.md). Capleton: [capleton2004.md](capleton2004.md).
- Why they matter (d): unison strings do not beat like independent oscillators, so a "unison" recording is not a single-string measurement; phantom partials sit among the true partials and can be mistaken for them. Tuovinen's thesis says phantom partials got prominent beyond about partial 20 and he examined spectra by hand to exclude them. Miljkovic et al. (JASA 2025, DOI 10.1121/10.0039660, abstract only) modify PFD to exclude phantom partials (harp; 64 percent of real tones improved), and MuPI code is at https://github.com/milosetf/MuPI (listing; MDPI paper DOI 10.3390/app15158293, page read). Verified: Capleton and Weinreich in full, Conklin from the abstract.
- Use: a phantom-partial exclusion step for PFD/NMF; a guard that B should be estimated on a single undamped or muted string. Work: low-medium.

### 14. Other Rigaud papers
- F. Rigaud, A. Drémeau, B. David, L. Daudet, "A probabilistic line spectrum model for musical instrument sounds and its application to piano tuning estimation", WASPAA 2013, DOI 10.1109/WASPAA.2013.6701879 (Crossref). Listing only. Possibly a way to estimate tuning from polyphonic audio.
- F. Rigaud, B. David, L. Daudet, "Piano sound analysis using non-negative matrix factorization with inharmonicity constraint", EUSIPCO 2012. Free: https://new.eurasip.org/Proceedings/Eusipco/Eusipco2012/Conference/papers/1569585169.pdf (listing only). This is the "Joint NMF" lineage our code cites as Rigaud et al.
- F. Rigaud, thesis "Models of music signals informed by physics" (2013), DOI 10.70675/07d92613zc745z4c0fza191z7109c79dfad8 (Crossref listing).

### 15. Henderson & Schettler (2022)
- "How to Tune a Stiff Sawtooth", Bridges 2022, pp. 363-366. Free: https://archive.bridgesmathart.org/2022/bridges2022-363.pdf. Proposes a tempering factor from a weighted geometric mean of coincident-partial ratios for stiff waveforms, claiming it beats matching only the first coincident pair. Abstract only (via search summary). Category (a), background; a small mathematical idea close to Shah & Välimäki's geometric-mean rule.

### 16-17. Perception background (d)
- J. Jaatinen, J. Pätynen, K. Alho, "Octave stretching phenomenon with complex tones of orchestral instruments", J. Acoust. Soc. Am. 146(5), 3203-3214 (2019), DOI 10.1121/1.5131244 (Crossref); J. Jaatinen, J. Pätynen, T. Lokki, "Uncertainty in tuning evaluation with low-register complex tones of orchestra instruments", Acta Acustica 5, 49 (2021), DOI 10.1051/aacus/2021045 (open access; abstract-level read: 31 musicians, tuning of low tones remains very uncertain). They show stretch with strictly harmonic tones, which challenges "stretch is purely B". The 2019 paper, full text read: 36 musicians (18 professional, 18 amateur, two of them authors), successive tones; preferred octaves were wider than 2:1, most at the top, and below A2 the stretch became smaller.
- T. Hubbard, "The Pythagorean comma and preference for a stretched octave", Psychology of Music (2021), DOI 10.1177/03057356211008959 (abstract only). A speculative account; low weight.
- A. de Cheveigné, "Why is the perceptual octave stretched? An account based on mismatched time constants within the auditory brainstem": bioRxiv DOI 10.1101/2022.12.05.519114 (Crossref listing; a later journal version was suggested by search results but I did not confirm it).
- R. Rasch, V. Heetvelt, "String inharmonicity and piano tuning", Music Perception 3(2), 171-189 (1985), DOI 10.2307/40285331 (Crossref). Cited by Jaatinen for B values on plain vs wound strings. Abstract read: strings of a medium grand; high strings are more inharmonic than low ones, which cancels part of the effect on beats.
- W. D. Ward 1954, Terhardt 1971, Terhardt & Zick 1975, Hartmann 1993, Rosner 1999 (DOI 10.2307/40285813): octave-enlargement perception; references only, listing from the bibliography of Jaatinen 2022 and Crossref.

### 18. Classic string-physics and measurement references
All verified as real (Crossref): Fletcher 1964, "Normal vibration frequencies of a stiff piano string", JASA 36(1), 203-209, DOI 10.1121/1.1918933; Fletcher, Blackham, Stratton 1962, "Quality of piano tones", JASA 34(6), 749-761, DOI 10.1121/1.1918192; Schuck & Young 1943, "Observations on the vibrations of piano strings", JASA 15(1), 1-11, DOI 10.1121/1.1916221; Young 1952, "Inharmonicity of plain wire piano strings", JASA 24(3), 267-273, DOI 10.1121/1.1906888; Martin & Ward 1961, "Subjective evaluation of musical scale temperament in pianos", JASA 33(5), 582-585, DOI 10.1121/1.1908730; Galembo & Askenfelt 1999, "Signal representation and estimation of spectral parameters by inharmonic comb filters with application to the piano", IEEE Trans. Speech Audio Process. 7(2), 197-203, DOI 10.1109/89.748124; Railsback 1938 abstract "Scale temperament as applied to piano tuning", JASA 9, 274, DOI 10.1121/1.1902056. Read: Fletcher 1964 ([fletcher1964.md](fletcher1964.md)), Young 1952 ([young1952.md](young1952.md)), Martin & Ward 1961 ([martin1961.md](martin1961.md)) Schuck & Young ([schuck1943.md](schuck1943.md)) and Railsback's two abstracts ([railsback1938.md](railsback1938.md)) in full. Jaatinen and Pätynen report that Railsback's original data are lost. The curve we use is read from Schuck and Young's graph of it, one drawing with no spread; this is a risk for using it as ground truth.

### 19. Unison preference and humidity (read in full)
- Kirk 1959: [kirk1959.md](kirk1959.md).
- Young 1949: [young1949.md](young1949.md).

## Open-source and commercial tools that document algorithms
- pianotunah (above, CC0) and the Entropy Piano Tuner (above) document theirs. The "inharmonicity" Rust tuner (github.com/anauseam/inharmonicity) and a PianoTuning repository (RobertBoganKang/piano_tuning) appeared in search results but I did not open them (listing only). The commercial Pianoscope app mentions an enhanced "tuning curve algorithm" with an 85 percent default weighting in its store text; no method is published. Search-result summaries only.

## Methods worth implementing, ranked by expected value over effort
1. **Octave-type tuning curve with A3-A4 temperament octave and smoothing** (pianotunah, Veritune patents, Rigaud octave type, Shah & Välimäki first-partial rule at the top). Highest value, low effort, and gives a transparent baseline that matches aural practice. It also separates "tuning rule" error from "B measurement" error in the benchmark.
2. **Parametric B(m) fit and parametric tuning curve (Rigaud 2013)**. Medium effort; improves robustness when single-note B is noisy and gives a compact description of any curve.
3. **MAT (or Hahn & Röbel) as a second B estimator next to PFD**. Medium effort; Tuovinen's comparison and Hahn & Röbel both say PFD is the weaker of the set, especially on the highest keys.
4. **Giordano dissonance-minimisation curve**: advised against as a method after reading it in full; see [giordano2015.md](giordano2015.md).
5. **Lattard-style beat-rate simulation**: nothing to build; it has no criterion to solve for. See [lattard1993.md](lattard1993.md).
6. **Polyphonic or music-based estimation (Dixon; Rigaud WASPAA)**. High effort, only needed if measuring from music is a goal.

## Things I could not confirm or that were wrong
- No machine-learning or neural method that outputs a tuning curve. The nearest are synthesis papers: "Sines, Transient, Noise Neural Modeling of Piano Notes" (arXiv 2409.06513; B treated as learnable) and "Physics-informed differentiable method for piano modeling" (Frontiers in Signal Processing, DOI 10.3389/frsip.2023.1276748). Neither tunes. ICASSP 2024 "Unsupervised Harmonic Parameter Estimation Using Differentiable DSP and Spectral Optimal Transport" (arXiv 2312.14507) is for harmonic tones, not inharmonic. No recent (2018+) high-resolution or Bayesian B estimator for piano turned up in my searches, which may mean a gap in my search, not in the field.
- No dataset with professional per-string tunings of all 88 keys was found beyond what is already used (Iowa, RWC, MAPS) and the Yamaha recordings of Tuovinen, which I did not find published.
- No peer-reviewed comparison of electronic vs aural tuning; only practitioner posts.
- Easy to get wrong: the NMF paper with inharmonicity constraint is EUSIPCO 2012, not WASPAA; Rasch & Heetvelt is Music Perception 3 (1985), not a JASA paper; Martin & Ward has a 1954 abstract (JASA 26, 932) and the 1961 paper (JASA 33, 582-585). Not checked: a 2024 Galembo, Askenfelt, Cuddy, Russo record in Crossref (Toronto Metropolitan University repository, DOI 10.32920/ryerson.14638011).
- Sethares: "Local consonance and the relationship between timbre and scale", J. Acoust. Soc. Am. 94, 1218-1228 (1993), DOI 10.1121/1.408175, and the book "Tuning, Timbre, Spectrum, Scale" (Springer, 1998, DOI 10.1007/978-1-4471-4177-8) exist (Crossref listing only). Not examined for piano-specific tuning.
