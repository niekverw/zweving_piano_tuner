# Railsback (1938), two meeting abstracts on piano tuning

The whole publication is two meeting abstracts; both read in full, pages looked at.

## Reference
O. L. Railsback, Eastern Illinois State Teachers College:

- (a) "Scale temperament as applied to piano tuning", J. Acoust. Soc. Am. 9, 274, 1938 (18th ASA meeting, abstract 24). DOI 10.1121/1.1902056.
- (b) "A study of the tuning of pianos", J. Acoust. Soc. Am. 10, 86, 1938 (abstract 18, session of May 3, 1938). DOI 10.1121/1.1902080.

## Question and method
(a) Do tuners produce equal temperament, or deviate systematically? "A number of pianos", measured right after tuning with a chromatic stroboscope; several tuners, where possible several pianos each. Each tone's deviation was plotted, charts compared and averaged.

(b) Do different tuners follow different patterns? Pitch of each note, right after tuning, same instrument. **16 grand pianos and 12 upright pianos**, different makes, different tuners (total number not given). Averages for four tuners, three grands each.

## Results
- Besides accidental deviations, octaves are stretched, more toward both ends.
- The four tuners follow about the same pattern on average; they differ at the extreme ends.
- So the average was taken **over the 16 grands**. It lies much nearer a line of true fifths than of true octaves, very close in the middle five octaves; at the ends the departure is considerably greater.
- **The 12 uprights depart still more.**
- Causes suggested: inharmonic overtones in the bass, and tuners overcompensating to avoid flatness.
- No curve, no values, no spread.

## "16 upright pianos"
Wrong, though Jaatinen and Pätynen (2022, p. 1146) cite abstract (a) for it, which gives no number. [Schuck and Young](schuck1943.md) print "average of 16 pianos" without the type; that these are the 16 grands is our inference (same number, only average described).

## The graph, and other drawings of it
The curve survives in Schuck and Young (1943, Fig. 11b). Cents; all read from figures, so approximate (+-0.5 to 1 for the 1943 graph, +-1.5 to 2 for the others). "App" is our f0 target.

| Key | Schuck & Young | Martin & Ward Fig. 1 | Giordano Fig. 4 | App |
|---|---|---|---|---|
| A0 | -33.6 | -37 | -37.5 | -34.5 |
| C1 | -29 | -29 | -28 | -27 |
| C2 | -9 | -9 | -9.5 | -8 |
| C3 | -4 | -3 | -1.5 | -3.5 |
| C4 | -0.5 | -1 | 0 | -1.5 |
| C5 | 1 | 0 | 0.5 | 0 |
| C6 | 1.5 | 2 | 3 | 0.5 |
| C7 | 14 | 10 | 10.5 | 5.5 |
| F#7 | 16 | 17 | - | 8 |
| A7 | 25 | 23 | 22.5 | 12 |
| C8 | none | 31 | 31.5 | 18 |

## Which quantity
The abstracts say only "pitch" and tones; no partial is named. A stroboscope reads a sounding partial; Schuck and Young set the graph beside curves for mode 1, Martin and Ward call it fundamental frequency, Giordano plots f1. So it is the first partial (our inference). It lies 600 log2(1+B) cents above f0: about 2.4 at C6, 7 at C7, 19 at C8 (B = 2.8e-3, 7.9e-3, 2.2e-2, the engine's rule), 0.7 at A4. The app takes that off, relative to A4 (REF-01).

## Limits
Abstracts only; averaging method, spread and piano sizes unknown.

## For our app and texts
- The "Railsback curve" is measured: what tuners did, not a method. Our methods called `railsback_*` calculate 2:1 octaves; the name is a convention (RB-03).
- May say: 16 grand pianos, measured right after tuning, uprights stretched more at both ends. Not: 16 uprights, or a number of tuners behind the average.
