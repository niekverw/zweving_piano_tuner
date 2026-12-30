# Jaatinen and Pätynen (2022), Inharmonicity, pitch and the tuning of piano tones

Checked. Not used in the app. Its redraw of Railsback's average used to be the source of the generic stretch (REF-01).

## 1. Reference and what was read

- Jussi Jaatinen, Jukka Pätynen, "Effect of inharmonicity on pitch perception and subjective tuning of piano tones", J. Acoust. Soc. Am. 152(2), 1146-1157, 2022. DOI 10.1121/10.0013572 (Crossref). Free PDF: https://acris.aalto.fi/ws/portalfiles/portal/98111997/Effect_of_inharmonicity_on_pitch_perception_and_subjective_tuning_of_piano_tones.pdf
- Full text read from the text layer. Values read from Fig. 5: section 5.

## 2. The idea in five sentences

Is the stretch of a piano a result of stiff strings, or do people like wide octaves anyway? The authors made piano tones by computer, once with the partials of the real strings and once with exact partials. Piano tuners tuned a whole keyboard with each kind. Tuners and orchestra musicians also set single octaves, with the two notes one after the other. They conclude that stiffness is the main reason, and that the final tuning is a compromise between beats and the octaves people hear as right. At the top, those octaves count more.

## 3. The method as specified

- **Tones** (Sec. III B): a Steinway D, one string per key, others damped, 96 kHz. Additive synthesis from the measured partials and their decay, plus the recorded attack. A factor b sets the partials: b = 0 as recorded, b = 1 exact multiples. Everything relative to A4 = 441.5 Hz.
- **Participants:** 15 professional piano tuners (12 men, 3 women, mean age 41.9; 4 with 6 years of experience or less, 11 with more) and 18 musicians from major orchestras in the Helsinki area.
- **Keyboard tuning** (tuners only): MIDI keyboard and a knob in steps of 1 cent, headphones. Every key started at a random place within 10 cents; A4 was fixed; any order. One tone per key, so no unisons.
- **Octaves:** 52 pairs of A and E flat, single and double octaves, 1.5 s per note, one after the other, start within 20 cents.
- **Which is higher?** 44 pairs of the same note with and without inharmonicity.
- **Damping:** B of the A notes of a grand with all other strings damped, half damped and free. B estimated with Rauhala et al. (2007).
- **Analysis:** generalized additive models. Curves count as different where their 95% confidence intervals don't overlap.

## 4. Unspecified or ambiguous

- The curves are only in the figures; no tables and no statement about data.
- How well a tuner's work with a knob and headphones stands for work on a piano is not tested.
- The difference from Railsback's curve is tested provisionally, because that curve has no published spread.

## 5. Data and results

- Partials as recorded: a curve that resembles Railsback's, but differs significantly, mostly below A1.
- Exact partials: a nearly straight curve, still significantly different from equal temperament. The four less experienced tuners bent it up more at the top.
- Single octaves: stretched at both ends of the keyboard with **both** kinds of tones, close to Railsback's curve. No noticeable difference between tuners and musicians.
- At the top, the tuners' stretch was larger than the 2:1 octave that Shah and Välimäki's listeners liked best.
- Tones with the recorded partials were mostly heard as higher than those with exact ones, up to C#7. Above it, answers were uncertain.
- Damping made no meaningful difference to the measured B of a string. So one string can be measured while the rest of the piano is free.
- **Read from Fig. 5** (+-0.5 cent; first partial): the 11 experienced tuners, recorded partials: A0 -17, A1 -9.8, A2 -5.2, A3 -3.0, A4 -1.4, A5 1.7, A6 8, C7 11.5, A7 about 25; exact partials: A0 about -1.6. More keys in [data/stretch.csv](data/stretch.csv). A4 was fixed, yet the drawn line isn't at 0 there and most single dots lie above it: we don't know why.
- About Railsback: they say the original studies have probably disappeared and the average survives through Schuck and Young (1943). On p. 1146 they cite Railsback's second abstract for "16 upright pianos"; it says [16 grands and 12 uprights](railsback1938.md), with the grands averaged.
- Strength: a direct comparison with experienced tuners, but with tones of one piano, over headphones and without unisons.

## 6. Testable claims and ideas

- **Not done:** compare Zweving curve (`modelled_b`) with the curves of the 15 tuners (Fig. 5). Limits: the values have to be read from a figure, and the tuners worked on computer-made tones, so B of those tones (Fig. 4) has to come from a figure too.
- A curve from B alone may be too flat at the top, where the tuners went wider than 2:1. Our default goes toward 4:1 there (MB-06), for another reason.

## 7. Software and data

- None offered.
