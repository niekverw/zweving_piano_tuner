# Rigaud, David, Daudet (2013), parametric model of piano inharmonicity and tuning

JASA paper read in full (formulas and figures from the page images), without its supplementary material.

**Reference.** F. Rigaud, B. David, L. Daudet, "A parametric model and estimation techniques for the inharmonicity and tuning of the piano", J. Acoust. Soc. Am. 133(5), 3107-3118, 2013. DOI 10.1121/1.4799806. Also read: the precursor on the estimator, [EUSIPCO 2012](https://new.eurasip.org/Proceedings/Eusipco/Eusipco2012/Conference/papers/1569585169.pdf). Not read: DAFx-11, pp. 393-399.

**Question.** Can B and the tuning of a whole piano be described with a few numbers, and estimated from recordings?

**Pianos.** Six sets: Iowa (1 grand), RWC (3 grands), MAPS (1 upright, 1 synthesizer with grand samples). No tuner took part. No listening test.

**B model** (Eq. 7-8, p. 3109). B(m) = exp(sB m + yB) + exp(sT m + yT), m = MIDI. The sum is a convenience, not physics; it smooths the step at the bass break.
- Treble fixed for all pianos: sT = 0.0926, yT = -13.64, least absolute deviation on the mean B of the six, C4-C8 (p. 3113). So B 3.1e-4 at C4, 2.6e-2 at C8, doubling every 7.5 semitones. They quote Young (1952) as 0.0944 and -13.68.
- Bass per piano: only sB, yB, least absolute deviation in ln B. In the examples four bass notes a fifth apart are enough (Figs. 7a, 8a, 10a). Start: sB = -0.089 (printed without the minus), yB = -7.
- Lowest B in the figures about 5e-5, highest bass B about 2e-4: all mild basses.

**Octave type** (Eq. 6, 9, 30). Partial 2ρ of the lower note lines up with partial ρ of the upper; ρ need not be whole. ρ(m) = κ/2 (1 - erf((m - m0)/α)) + 1: a chosen shape, κ+1 in the bass, 1 (2:1) at the top. Start values below.
- Found from B and F0 of tuned pianos. The mean is over **three** grands (RWC 2, RWC 3, Iowa), taken as well tuned from the look of their curves (table below). So between 8:4 and 10:5 in the bass, about 6:3 to 4:2 in the middle, 2:1 at the top.
- Two pianos are shown singly. Their lines are alike; single octaves scatter from under 3 to over 7 in the bass. The authors blame bridge coupling and tuners' other checks.
- Range they consider reasonable: ρ+1 and ρ-1 (not below 1; the text prints "min" where Fig. 9 shows max). Arbitrary, they say.

**Curve.** From A4 only the A's are tuned, octave by octave; a Lagrange polynomial through their first-partial deviations gives the rest; one global shift, fitted on F3-F4. For the out-of-tune RWC 1 it gives about -22 cents at A0 and +36 at C8 (Fig. 10b). Not compared with a tuner's result; they say that is still to do.

**Values per piano.** The paper prints no fitted parameters per piano (perhaps in the supplement). **Everything in this table is read from figures by eye**: B about 10%, ρ about 0.1, cents about 1.

| | figure | A0 | A1 | A2 | A3 | A4 | A5 | A6 | A7 |
|---|---|---|---|---|---|---|---|---|---|
| ρ, RWC 3 (line) | 7b | 4.8 | 4.8 | 4.2 | 2.8 | 1.5 | 1.05 | 1 | - |
| ρ, RWC 2 (line) | 8b | 5.3 | 4.7 | 3.8 | 2.9 | 2.2 | 1.6 | 1.3 | - |
| ρ, mean of three (line) | 9 | 4.6 | 4.4 | 3.8 | 2.8 | 1.9 | 1.3 | 1.1 | - |
| first partial, cents from ET, RWC 3 (model) | 7c | -8.5 | 0 | 2.5 | 4 | 6 | 8.5 | 14.5 | 31 |
| same, RWC 2 (model) | 8c | -5.5 | -2 | 0.5 | 2 | 4.5 | 8.5 | 17 | 37 |

| B used for the bass fit (points) | figure | C1 | G1 | D2 | A2 |
|---|---|---|---|---|---|
| RWC 1 | 10a | 1.7e-4 | 1.0e-4 | 1.0e-4 | 1.1e-4 |
| RWC 2 (step x2.5 between C#2 and D2) | 8a | 5e-5 | 5e-5 | 1.15e-4 | 9.5e-5 |
| RWC 3 | 7a | 9e-5 | 5.5e-5 | 6e-5 | 8e-5 |

**Values printed in the text** (p. 3113):

| | slope per key | intercept |
|---|---|---|
| treble line, six pianos | 0.0926 | -13.64 |
| treble line, their reading of Young 1952 | 0.0944 | -13.68 |
| bass line, start value | -0.089 | -7 |
| octave type, start values | κ 3.5, m0 60, α 25 | shift 5 cents |

**Estimator.** NMF, Kullback-Leibler cost, penalty towards the stiff-string law (0.125, 5e-3 from iteration 100 of 150). 500 ms Hann windows, 22050 Hz, at most 30 partials, partials below the noise left out of the penalty. Works on known chords too. Mean B error A0-G3: 0.33% synthetic, 0.76% real; PFD 0.78% and 3.3% (p. 3114). Treble notes with several peaks per partial can be slightly biased.

**Limits.** Mine: near C8 only one or two partials lie under 11 kHz, so B there leans on the start value; "well tuned" is an assumption; ρ blows up where B is small, since a cent of tuning is then many units of ρ.

**Software.** None by the authors. A [Python version](https://github.com/beiciliang/estimate-f0-inharmonicity) by a third party is the base of our `joint_inharmonicity.py`; what we changed is in `docs/deviations.md`, NMF-02.

**Against our code** (`modelled_b`; MB-10 in `docs/deviations.md`)
- Same B form. We fit the treble too and use a Huber loss, a prior and an optional step.
- Treble line: B at C8 1.18 times ours. Their slope instead of ours in the prior moves our curves by at most 0.7 cents on recorded keys (four pianos).
- Treble curve: theirs ends in 2:1, ours blends in 4:1. On our B the two still agree within about 3 cents from A4 to C8 (Keys, Iowa, CP70), because theirs is wider around A4-A5.
- **Bass: ours is narrower** (6:3, ρ = 3, from C2 down; MB-12). First partial at A0 on the Iowa B: ours -10 (with 4:2 it would be -5), theirs -23. The Iowa recordings themselves lie between: 22-27 -14 (4:2 -5, theirs -18), 28-59 within about 2 cents of 4:2. On the CP70, with ten times the B, their rule gives -130 cents at E1: ρ from mild basses doesn't carry over.
- NMF: ours is typically within 1% of Figs. 7, 8 and 10 in B and 0.3 cent in pitch, where it gives a value (NMF-05). It starts from our own B, not from the paper's typical line, and doesn't resample to 22050 Hz.
