<img src="docs/images/icon.svg" width="112" alt="Zweving logo">

# Zweving: a piano tuner

A free, open-source piano tuning app that runs in your browser. Record your piano note by note, get a tuning curve made for that piano, and tune it with a live meter.

It's also a research project: we built tuning methods from the scientific literature, so you can compare them on your own recordings. Out of that came our own method, the [Zweving curve](https://zweving.com/zweving-curve), which the app recommends:

- **Made for your piano.** It uses the stiffness of your own strings. Generic stretch is an average of other pianos.
- **12 keys are enough.** One smooth line through their stiffness fills in the rest. Record more for a more precise curve, especially around where the strings change: from copper to steel, or from one string to two or three.
- **Forgives a bad recording.** One usually changes the line only a little.
- **Follows a jump in stiffness.** For example, where the wound bass strings end. No other curve here looks for one.
- **Backed by published measurements.** The highest notes are hard to measure, so there it also uses data from six other pianos (Young, 1952).
- **Different rules for bass and top.** A study of three grands that looked well tuned found that too. 2:1 octaves uses one rule everywhere.
- **You choose the stretch.** Try Wide on a grand with long bass strings, and Mild if they're very stiff, as in a Yamaha CP70.

Your piano doesn't have to be in tune when you record it. You can also [reuse the code](backend/engine/zweving_curve.py): the whole method is in one file.

![Tuning A4: the pointer moves to the middle while the pin is turned, the page says in tune, and the string is marked as tuned](docs/images/tuning.webp)

The app helps you get to know your piano too: which notes are out of tune, how stiff the strings are, and how the tone changes from the bass to the top.

*Zweving* is Dutch for the beating you hear between two strings that are slightly out of tune.

Piano strings are stiff, so their partials (overtones) are slightly too high. If you tune every note to exact equal temperament (the plain scale), the octaves beat. So tuners make octaves a little wider. That’s called stretch, and how much you need depends on the piano. The app measures the stiffness (inharmonicity) of the notes you record. From that it calculates a tuning curve: how high each note should be.

You can try it at **https://zweving.com**. You can look at every public piano there and try everything on it. You only need an account to save your own pianos, and you can make them private.

Read more:

- [How to tune a piano](https://zweving.com/how-to-tune-a-piano): doing it yourself, step by step.
- [Piano tuning research](https://zweving.com/piano-tuning-research): what's known and what isn't, in plain words.
- [Technical review](https://zweving.com/piano-tuning-research/technical): the same subject with formulas, tables and data.
- [How the Zweving curve works](https://zweving.com/zweving-curve): our own tuning curve, from the idea to the formulas and the code.

## How it works

### 1. Record

Play the 12 keys that the app marks, every C and F from C1 to F6. That's enough for a curve over the whole keyboard. On our eight pianos, most notes were within 1 cent of the curve from all keys, and the worst key was 8.4 cents off. Record more keys for a more precise curve. The app starts recording by itself, measures the pitch and stiffness, and tells you if a note needs another try, or if what it heard is the note an octave away.

![The Record page: A4 is being recorded, under a keyboard that shows which notes are recorded](docs/images/record.png)

### 2. Analyze

See the tuning curves for your piano on top of each other: our own, several published ones, and the average of 16 grand pianos measured right after tuning in the 1930s. Pick the one to tune to. When it's clear from the measurements, a line shows where the type of string probably changes, for example from the bass section to the next.

<table>
<tr>
<td width="50%" valign="top">
<img src="docs/images/analyze-pitch.png" alt="Pitch: the recommended tuning curve, with a dot for each note as it was recorded"><br>
<b>Pitch</b><br>
The curve to tune to. Turn on <em>As recorded</em> to see how high each note was.
</td>
<td width="50%" valign="top">
<img src="docs/images/analyze-in-tune.png" alt="In tune?: 14 notes are out of tune, with a bar for each note that was checked"><br>
<b>In tune?</b><br>
Which notes may need work: their strings don't match, or they don't fit their octaves, fifths and fourths. It can't check every note.
</td>
</tr>
<tr>
<td width="50%" valign="top">
<img src="docs/images/analyze-stiffness.png" alt="Stiffness: a dot for each string, along a line that falls and rises again"><br>
<b>Stiffness</b><br>
Whether the strings suit each other. A key far off the line may have a different kind of string, or was measured badly.
</td>
<td width="50%" valign="top">
<img src="docs/images/analyze-overtones.png" alt="Overtones: a column for each key, darker where a partial is stronger"><br>
<b>Overtones</b><br>
Which keys sound different from nearby keys. It shows how strong the partials (overtones) of every key are.
</td>
</tr>
</table>

*In tune?* shows a Henry F. Miller, the other three graphs a CP70.

### 3. Tune

Choose a string, mute the others and play. The meter shows how far off you are and which way to turn. Mark the string as tuned, and the app goes on to the next one. If you don't tune to 440 Hz, set the pitch of A4 for your piano, from 425 to 445 Hz.

![The Tune page: A4 is 4 cents too high and the app says to lower it](docs/images/tune.png)

On a phone, Record and Tune fit on one screen. You can add Zweving to your home screen and open it like an app:

<img src="docs/images/phone-tune.png" width="300" alt="The Tune page on a phone: A4 is in tune">

The Record and Tune pictures show the app listening to a Steinway from the University of Iowa samples. In the Tune pictures, we shifted the pitch of a recording.

## What it can't do

- **It can't tell you when strings match.** It shows the beats between the strings of a note and points out some that don't match, but you have to hear when the beats are gone.
- **It doesn't replace a tuner.** Turning pins takes practice, and strings can break. For a piano far below pitch, or one you care about, call a professional.
- **The highest notes are often an estimate.** They have too few partials to measure stiffness well. The app marks them as estimated.

## The methods

| In the app | What it does | Source |
|---|---|---|
| [Zweving curve](https://zweving.com/zweving-curve) (recommended) | Calculated from how stiff the strings of your piano are, over the whole keyboard | Ours, using ideas from [Rigaud et al. 2013](https://doi.org/10.1121/1.4799806) and [Young 1952](https://doi.org/10.1121/1.1906888) |
| Entropy Piano Tuner | Looks for the tuning where the partials of all notes overlap most | A port of the [program](https://gitlab.com/tp3/Entropy-Piano-Tuner) by Haye Hinrichsen and Christoph Wick |
| 2:1 octaves: PFD, NMF, combined | Lines up the 2nd partial of the lower note with the upper note in every octave | The tuning: [Schuck and Young 1943](https://doi.org/10.1121/1.1916221). Stiffness from [Rauhala et al. 2007](https://doi.org/10.1121/1.2719043) and [Rigaud et al. 2013](https://doi.org/10.1121/1.4799806) |
| Entropy, per-octave limits | Our rebuild of a later entropy method, to compare, not to tune by | [Szwajcowski and Pilch 2020](https://doi.org/10.1016/j.apacoust.2020.107359) |
| Tuner's intervals (CRI) | Goes from key to key by intervals, as a tuner does; to compare, not to tune by | [Tuovinen et al. 2019](https://doi.org/10.5281/zenodo.3249293), [Hodgkinson et al. 2009](https://mural.maynoothuniversity.ie/id/eprint/2338/) |
| Generic stretch | The average of 16 grand pianos, not measured on yours | Railsback 1938, read from [Schuck and Young 1943](https://doi.org/10.1121/1.1916221) |

[docs/deviations.md](docs/deviations.md) lists where the code departs from the papers and why. [docs/literature](docs/literature/README.md) has notes on each paper, and [docs/literature/data](docs/literature/data/README.md) the numbers behind the technical review.

## Run it yourself

You need Linux, Git, OpenSSL and Docker Engine 28 or newer with Compose.

```
git clone https://github.com/niekverw/zweving_piano_tuner.git
cd zweving_piano_tuner
./run.sh
```

Open http://localhost:5180 and create an account to save your piano. The first start builds the images, which takes a few minutes, and makes a database password in `secrets/`. Recordings go to `backend/storage`.

- `./run.sh stop` stops the app, `./run.sh backup` saves the database and recordings, and `./run.sh help` lists the rest.
- The containers run as user 1000. If `id -u` gives another number, make `backend/storage` writable for user 1000 after the first start.
- Browsers allow the microphone only on `localhost` or over https. The app can be reached only from the computer it runs on, so to use it from a phone you need an https proxy or tunnel. Point a Cloudflare tunnel at port 5183 and put the address in a file named `.env`, then run `./run.sh` again:

  ```
  PIANO_PUBLIC_ORIGIN=https://piano.example.com
  ```

## Development

The backend is Python (FastAPI, NumPy, SciPy) with PostgreSQL; the frontend is React and TypeScript. `./run.sh test` runs the backend tests in Docker. The frontend tests run with `npm test` and `npm run test:e2e` in `frontend/`. Setup, layout and the rules for changing the measurements are in [docs/development.md](docs/development.md).

## Cite or star this work

If you use the research, the data or the code, please cite it:

> Verweij, N. (2026). *Zweving: piano tuning curves from string stiffness*. https://github.com/niekverw/zweving_piano_tuner

Did you use one of the published methods? Then please cite its paper too. And if Zweving helped you, a star on GitHub helps others find it.

## Credits

- Haye Hinrichsen and Christoph Wick, for the [Entropy Piano Tuner](https://gitlab.com/tp3/Entropy-Piano-Tuner). `backend/engine/ept.py` is a modified Python port of it.
- Beici Liang, for [estimate-f0-inharmonicity](https://github.com/beiciliang/estimate-f0-inharmonicity). `backend/engine/joint_inharmonicity.py` is adapted from it; the file lists the changes. That repository names no license.
- The [University of Iowa Electronic Music Studios](https://theremin.music.uiowa.edu/MISpiano.html), for the Steinway samples in the tests and pictures, played by Evan Mazunik.
- The Braille Institute, for the typeface [Atkinson Hyperlegible Next](https://www.brailleinstitute.org/freefont/) (SIL Open Font License).

## License

[GPL-3.0-or-later](LICENSE)

This covers the code. Recordings in the live app have their own licenses and aren't part of this repository. The app's About page credits the public ones.
