# Gràcia and Sanz-Perela (2016), The wave equation for stiff strings and piano tuning

Checked. Not used in the app. Section and equation numbers are those of the arXiv preprint, v2.

## 1. Reference and what was read

- Xavier Gràcia, Tomás Sanz-Perela, "The wave equation for stiff strings and piano tuning", accepted for Reports@SCM (Societat Catalana de Matemàtiques), 2016. Preprint: https://arxiv.org/abs/1603.05516 (v2, 16 pages).
- Full text of the preprint read, from its text layer. The proofs were not checked. The journal version was not compared.

## 2. The idea in five sentences

The paper solves the wave equation of a string with stiffness exactly and gets the usual formula for the partials. With those partials and a model of roughness after Plomp and Levelt, it calculates how dissonant two notes sound at each distance. Because the partials are stretched, the least dissonant octave and fifth are wider than in 12-tone equal temperament. The authors then look for one size of semitone, the same for the whole scale, that suits this best. A scale in which the 3rd partial of a note lines up with the 2nd partial of its fifth comes closest to the calculated optimum once B is large enough.

## 3. The method as specified

- **String** (Sec. 2): Euler-Bernoulli stiffness, pinned ends (u = 0 and u_xx = 0). Partials f_n = n f0 sqrt(1 + B n^2) (Eq. 14), B = pi^3 E R^4 / (4 tau L^2) for a round string. The same modes of vibration as without stiffness. Clamped ends give no closed formula. Uniqueness is proved for both kinds of ends (Theorem 2.2).
- **Roughness of two pure tones** (Sec. 3), after Sethares: d = min(l1, l2) (exp(-b1 s (f2 - f1)) - exp(-b2 s (f2 - f1))), s = x* / (s1 f1 + s2), with b1 = 3.5, b2 = 5.7, x* = 0.24, s1 = 0.021, s2 = 19. Two notes: the sum over all pairs of partials.
- **Scales by meeting partials** (Sec. 4.1, Eq. 23). A(m,n): partial m of the lower note meets partial n of the upper one, and the interval is divided into equal steps. A(2,1): octave, 12 steps. A(3,1): twelfth, 19 steps. A(3,2): fifth, 7 steps.
- **Scale by least mean dissonance** (Sec. 4.2, Eq. 24): weighted sum of the dissonance of the 12 intervals above one note, weights (1, 1, 4, 4, 5, 2, 6, 4, 4, 2, 1, 10), step ratio searched between 1.0585 and 1.061.
- Values: f0 = 440 Hz, 6 partials, loudness 1/n, B from 0.0004 to 0.002 (down to 0 as a check).

## 4. Unspecified or ambiguous

- The step ratios and optimum are given only as formulas and in Fig. 5, not in a table.
- Equal steps for a whole piano need one B for all strings. The authors say this is approximately true in the middle third of the keyboard. For the bass they say another analysis is needed; in the treble they neglect the weak upper partials.
- How the result would change with note (only 440 Hz was used) or with measured strengths of partials.

## 5. Data and results

- Calculated only: no recordings, no real piano, no listeners.
- Compared with the calculated optimal semitone, A(3,2) is closer than equal temperament for B above 0.00025, closer than A(2,1) and A(3,1) for B above 0.0005, and the same as the optimum for B above 0.001.
- With B = 0 the optimum is the ordinary semitone.
- "Quite similar" results with equal loudness, equal weights, or 7 partials.
- Strength: the mathematics of the string is standard. The tuning advice rests on one roughness model and on equal B.

## 6. Testable claims and ideas

- Not tried here: a scale with 3:2 fifths against `modelled_b` in the middle of the keyboard, for B of our own pianos. By Young's rule (PIT-11) B is 3.5e-4 at C4 and about 8e-4 at A4: inside the range where A(3,2) beats equal temperament, below the one where it equals the optimum.
- A roughness objective with the measured B and strengths of each note, instead of one B for all, would drop the paper's main assumption. See also idea 7 in [README.md](README.md).

## 7. Software and data

- The figures were computed with Matlab. No code or data is offered.
