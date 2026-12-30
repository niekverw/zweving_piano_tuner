# Literature record

Our notes on the papers, for developers. To read about the subject, start with [Piano tuning research](https://zweving.com/piano-tuning-research), in plain words, or the [technical review](https://zweving.com/piano-tuning-research/technical), with all numbers.

This page has the index, links to software and data, the derivation of the 2:1 octave, and ideas to test. Elsewhere:

- Where our code departs from a paper: [docs/deviations.md](../deviations.md).
- Further papers, and how much of each we read: [missing-papers.md](missing-papers.md).
- The data behind the technical review: [data/](data/README.md).

The papers themselves aren't in this repository: follow the links.

## Index

| Paper | What we use it for | Read | Software by the authors | Data by the authors |
|---|---|---|---|---|
| [Hinrichsen 2012](hinrichsen2012.md), entropy tuning ([arXiv 1203.5101](https://arxiv.org/abs/1203.5101)) | The entropy objective: sum of all keys' A-weighted, 1-cent log-binned spectra, +-1 cent Monte Carlo | Full text (preprint v2) | **Yes**, a different later program: Entropy Piano Tuner, GPL v3+ (see below) | No |
| [Rauhala, Lehtonen, Valimaki 2007](rauhala2007-pfd.md), PFD ([DOI](https://doi.org/10.1121/1.2719043)) | B estimate from the strongest peaks (`inharmonicity.py`) | Full text | **Yes**: [pfd.m](https://research.spa.aalto.fi/publications/papers/icmc07-pfd/) (Matlab, 2007; not run) | [Test signals with their B](https://research.spa.aalto.fi/publications/papers/pfd/); uses Iowa Steinway |
| [Plomp, Levelt 1965](plomp-levelt1965.md) ([DOI](https://doi.org/10.1121/1.1909741)) | Roughness curve versus critical bandwidth; not in the app | Read (OCR scan, page images); historical review skimmed | No | Graphs only |
| [Szwajcowski, Pilch 2020](szwajcowski2020.md) ([DOI](https://doi.org/10.1016/j.apacoust.2020.107359)) | Per-pitch-class entropy, per-octave bounds (Table 1), PSO, listening test | Full text | No | Scores and the calculated tuning printed, the tuner's tuning only drawn (Fig. 6); public samples ([K18](https://archive.org/details/K18UprightPiano), CC BY). Its supplement only says: data on request |
| [Tuovinen, Hu, Valimaki 2019](tuovinen2019.md) ([DOI](https://doi.org/10.5281/zenodo.3249293)) | CRI sequential tuning (`cri.py`); MAT estimator | Full text; thesis read (CRI-05) | None found | None found |
| [Hodgkinson et al. 2009](hodgkinson2009.md), MAT ([PDF](https://mural.maynoothuniversity.ie/id/eprint/2338/)) | The MAT estimator used inside CRI | Full text (web copy) | A later version: [MAT.m](https://github.com/saintmatthieu/median-adjustive_trajectories), on an account in the first author's name (no license; not run) | Iowa Steinway samples |
| [Rigaud, David, Daudet 2013](rigaud2013.md), B along the keyboard, octave types, joint NMF ([DOI](https://doi.org/10.1121/1.4799806)) | `zweving_curve.py` (B model), `joint_inharmonicity.py` | Full text, without the supplement; precursor EUSIPCO 2012 read | No author code found; ours is adapted from a third-party Python version without a license | RWC, MAPS (third party) |
| [Young 1952](young1952.md) ([DOI](https://doi.org/10.1121/1.1906888)) | Prior for treble B (PIT-06, PIT-11) | Full text | No | Table II only |
| [Fletcher 1964](fletcher1964.md) ([PDF](https://physics.byu.edu/docs/publication/1501)) | Check of the prior at C8 (PIT-11) | Full text | No | String table of one upright |
| [Railsback 1938](railsback1938.md) ([DOI](https://doi.org/10.1121/1.1902056), [DOI](https://doi.org/10.1121/1.1902080)) | Generic stretch (REF-01): what was measured | Full text: two abstracts, no numbers for the curve | No | No |
| [Schuck, Young 1943](schuck1943.md) ([DOI](https://doi.org/10.1121/1.1916221)) | Generic stretch (REF-01): the graph of Railsback's average | Full text | No | Graphs only |
| [Lattard 1993](lattard1993.md) ([DOI](https://doi.org/10.1121/1.407059)) | Not in the app; compared with CRI | Full text | No | Tables for one grand |
| [Giordano 2015](giordano2015.md) ([DOI](https://doi.org/10.1121/1.4931439)) | Not in the app: octaves of least roughness | Full text | No | No |
| [Martin, Ward 1961](martin1961.md) ([DOI](https://doi.org/10.1121/1.1908730)) | Background: a listening test of stretch | Full text | No | No |
| [Weinreich 1977](weinreich1977.md) ([DOI](https://doi.org/10.1121/1.381677)), and his 1990 lecture | Background: unisons, decay | Full text | No | No |
| [Capleton 2004](capleton2004.md) ([DOI](https://doi.org/10.1121/1.1636461)) | Background: false beats | Full text | No | No |
| [Kirk 1959](kirk1959.md) ([DOI](https://doi.org/10.1121/1.1907673)) | Background: preferred differences between the strings of a note | Full text | No | Ranks only |
| [Young 1949](young1949.md) ([DOI](https://doi.org/10.1121/1.1906552)) | Background: humidity | Full text | No | Table I and graphs |
| [Jaatinen, Pätynen 2022](jaatinen2022.md) ([DOI](https://doi.org/10.1121/10.0013572)) | Background: stretch tuned with and without inharmonicity | Full text | No | No (curves in figures) |
| [Gràcia, Sanz-Perela 2016](gracia2016.md) ([arXiv 1603.05516](https://arxiv.org/abs/1603.05516)) | Not in the app: equal steps from partials that line up, or from least roughness | Full text (preprint v2) | No (Matlab, not released) | No (calculated only) |

### Citations to get right

- PFD is Rauhala, **Lehtonen**, Valimaki, JASA **121(5)**, EL184-EL189 (2007).
- The inharmonic comb filter paper is Galembo and Askenfelt (1999), IEEE Trans. Speech Audio Process. 7(2), 197-203.
- Hinrichsen is also in the journal Revista Brasileira de Ensino de Fisica 34(2), 2012, DOI 10.1590/S1806-11172012000200004; read here: the arXiv v2 preprint.
- CRI is Tuovinen, Hu, Valimaki (2019); MAT is Hodgkinson, Wang, Timoney, Lazzarini (2009).

## Software and data availability, with URLs

- **Entropy Piano Tuner** (Hinrichsen and Wick): https://gitlab.com/tp3/Entropy-Piano-Tuner ; license GNU GPL v3 or later (COPYRIGHT file reads "Copyright 2018 Haye Hinrichsen, Christoph Wick"; `gpl_v3.md` in root); 725 commits, created 2015-05-18; build with Qt/qmake; project homepage piano-tuner.org (not fetched). The algorithm code is in `modules/algorithms/entropyminimizer/` (files `entropyminimizer.cpp`, `auditorypreprocessing.cpp`). **It differs from the 2012 paper**: see [hinrichsen2012.md](hinrichsen2012.md), section 7. The constants there come from a summarizing web fetch; those re-read in the source are in `docs/deviations.md` (ENT-08 to ENT-13, ENT-18).
- Python entropy tuner by a third party: https://github.com/RobertBoganKang/piano_tuning (not read, license unknown).
- Third-party Python port of the Rigaud estimator: https://github.com/beiciliang/estimate-f0-inharmonicity (no license file listed; 2 commits). Matlab version said to be in a SoundSoftware project (https://code.soundsoftware.ac.uk/projects/inharmonicityestimation, unreachable here).
- Hodgkinson MAT PDF: https://mural.maynoothuniversity.ie/id/eprint/2338/ (CC BY-NC-SA).
- Tuovinen: https://doi.org/10.5281/zenodo.3249293 (Zenodo, paper only); master's thesis https://core.ac.uk/download/190045424.pdf.

## The 2:1 octave condition

Let the lower note have nominal f0_L and coefficient B_L, the upper note f0_U and B_U. Partial n of a string is f_n = n f0 sqrt(1 + B n^2). Tuning the octave so that partial 2 of the lower note coincides with partial 1 of the upper note requires

    2 f0_L sqrt(1 + 4 B_L) = f0_U sqrt(1 + B_U)
    => f0_U / (2 f0_L) = sqrt(1 + 4 B_L) / sqrt(1 + B_U)

The stretch of the octave, in cents:

    s(2:1) = 1200 log2( sqrt(1 + 4 B_L) / sqrt(1 + B_U) ) = 600 log2( (1 + 4 B_L) / (1 + B_U) )

If B_L = B_U = B: s = 600 log2((1 + 4B)/(1 + B)), about 2597 B cents for small B. The same condition expressed with the measured first partials f1 = f0 sqrt(1+B) (Hinrichsen Eq. 4 uses r_n = f_n / f_1) gives 600 log2((1+4B_L)/(1+B_L)) for the ratio of first partials, which is identical when B_L = B_U. Generalization: coincidence of partial 2j (lower) with partial j (upper) gives 600 log2((1 + 4 j^2 B_L)/(1 + j^2 B_U)); j = 2 is the "4:2" rule (Hinrichsen Eq. 4), j = 3 the "6:3" rule. Tuovinen et al. write the same condition as Eq. 10 with k = 2, l = 1, c = 0.

Numerical check (root finder on explicit partial frequencies against the closed form; equal B; all digits agree):

| B | 2:1 cents | 4:2 cents | 6:3 cents | 2597 B |
|---|---|---|---|---|
| 1e-4 | 0.2596 | 1.0377 | 2.3319 | 0.2597 |
| 4e-4 | 1.0377 | 4.1384 | 9.2654 | 1.0388 |
| 1e-3 | 2.5904 | 10.2847 | 22.8587 | 2.5970 |
| 3.6e-3 | 9.2654 | 36.1005 | 77.8860 | 9.3492 |
| 1e-2 | 25.3369 | 94.5248 | 191.5671 | 25.9700 |

Unequal B (B_L = 1e-3, B_U = 2e-3): solved 1.72606 cents, closed form 1.72606 cents. These are per-octave increments; the deviation of a note from ET is the sum of increments from the anchor (A4 = 0 cents) outwards. `backend/evaluation/metrics.py::octave_delta_cents` implements this formula.

## Ideas from the literature (hypotheses and tests)

1. **Partial-coincidence start, entropy refinement.** Hinrichsen's conclusion suggests it; EPT does it (initial curve from measured B, then bounded entropy moves; our `entropy_ept`). Hypothesis: starting from the 4:2/2:1 blend and bounding each key by tolerance bands removes the run-to-run scatter that both Hinrichsen and Szwajcowski report, with little change in the mean curve. Test: 20 seeds on synthetic pianos with known B; compare inter-seed spread and RMS distance from the partial-coincidence curve with ET-start Monte Carlo.
2. **Pitch-class sums plus a few cross-pitch-class terms.** Szwajcowski's octave-only sums give the stretch; Hinrichsen found all-key sums keep intervals near ET but also fit ET-beating. Hypothesis: a small weight on non-octave pairs preserves the octave stretch and adds a fifth/third compromise. Test: synthetic piano; octave beating (oracle) versus fifth and third beat deviations from ET.
3. **Use-weighted objective.** Szwajcowski suggests that weighting keys by how often they are played would repair the poor rating of SEMT (the pianists complained about the mid-bass). Hypothesis: down-weighting the outer two octaves reduces mid-range deviation from the partial-coincidence curve at a small entropy cost. Test: RMS error by register on synthetic pianos with and without the weights (the listening result itself cannot be reproduced).
4. **CRI as an initializer and as an interval-aware regularizer.** CRI uses many intervals in one least-squares step, the 2:1 rule only octaves. Hypothesis: with realistic B(k), CRI with octave-only intervals reproduces the 2:1 curve exactly, and adding fifths/thirds adds a bounded perturbation (the paper's 5.1 cents RMS to a tuner might be that perturbation). Test: engine CRI versus the oracle CRI (`backend/evaluation/oracle_cri.py`) with true B, then with PFD/MAT B.
5. **Error propagation from B to stretch.** d s / d B is about 2597 cents per unit B for 2:1 (about 10 400 for 4:2 and 23 400 for 6:3 at small B). Hypothesis: a relative B error of a few percent changes the 2:1 stretch by under 0.1 cent in the bass but by a few tenths of a cent where B approaches 1e-2 (stretch is proportional to B for small B). Test: perturb the true B of synthetic notes by relative errors drawn from the measured PFD and MAT errors, and push them through the 2:1 formula.
6. **Smooth B(k) before using it.** Rigaud's keyboard-wide models (JASA 2013) and EPT's log-linear extrapolation both do this; so does our `modelled_b` (MB-01). Hypothesis: smoothing B across keys reduces the octave-stretch error more than it increases bias at the wound-string break. Test: synthetic piano with a step in B at the bass bridge; compare raw versus smoothed.
7. **Dissonance objective from Plomp and Levelt instead of entropy.** Same pair-summing idea, parametrized by critical bandwidth. Hypothesis: smoother tuning curves, because the objective is smooth in the shifts. Test: implement with a stated parametrization, check repeatability and agreement with the partial-coincidence curve; Giordano did this for the octaves of one piano ([giordano2015.md](giordano2015.md), with the reasons not to build it as a method).
8. **Partial-count dependence of weighted CRI.** Tuovinen observed over-stretch when high partials get too much weight; entropy objectives with a wide frequency range should show the same. Test: sweep the maximum partial/frequency limit for each method and plot stretch against limit.

## Measurement standards that make comparisons fair

- Report deviations of f0 and of the first partial separately (they differ by 600 log2(1 + B) cents, 0.9 cent at B = 1e-3, 8.7 cents at B = 1e-2).
- State A4 handling for every method (fixed 440 Hz, fitted, or left to drift), since entropy objectives barely fix absolute pitch.
- State reference curves per method: 2:1, 4:2, 6:3 (Hinrichsen), tuner's curve (Tuovinen), aural tuning (Szwajcowski, Hinrichsen).
