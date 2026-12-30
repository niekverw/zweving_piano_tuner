# Numbers behind the technical review

The tables and figures of https://zweving.com/piano-tuning-research/technical (`frontend/src/features/research/technical`) are made from these files when the site is built, and the page offers them as downloads. Every number is printed in a paper, read from a figure (then with its reading error) or calculated by us; the file says which. Keys are named by note and MIDI number (A4 = 69). An empty cell is not known or not measured, never zero.

| File | One row is | Columns |
|---|---|---|
| `studies.csv` | a study | `refs` (ids in `sources.ts`), study, instruments, people, kind (measured, calculated, listened, tuned by ear), main result, main limitation (not shown in Table 1), and what we found of its data and code (before 2000: what the paper prints) |
| `limitations.csv` | a finding behind section 8, or about one of the other studies | method or study, `refs`, kind (doesn't add up, data and code, our run), place, finding, what it means for a reader |
| `stiffness.csv` | a key of a source | `B_measured`: per note, only where it counts for the curve; `B_line`: the published line, or for our eight instruments the fitted line; `kind` |
| `stretch.csv` | a key of a source | `cents` of the sounding first partial from equal temperament, A4 = 0 unless `how` says otherwise; `reading_error_cents` |
| `octave-types.csv` | an octave, by its lower note | `rho`: partial 2 rho of the lower note lines up with partial rho of the upper one. Read from Rigaud and others 2013, Fig. 9, about 0.1; the line is a mean of three grands |
| `tuner-comparisons.csv` | a range of keys in a study | calculated tuning minus the tuner's, in cents: mean and root mean square |
| `listening-tests.csv` | a condition of a listening test | score, 95% interval and where the interval comes from |
| `zweving-curve.csv` | a recorded key of a piano in the app | For https://zweving.com/zweving-curve: `B_measured` (only where it counts), `B_line`, `recorded` (only where the pitch was measured) and the curves, in cents of f0 from equal temperament |

Our own measurements are those of the eight pianos in the app, with its default settings. After a piano is analyzed or its curves are calculated again, run this in `backend/`:

    venv/bin/python -m evaluation.doc_numbers                # reads http://localhost:5180; another address as an argument

It writes our rows in `stiffness.csv`, all of `zweving-curve.csv` and two tables in [deviations.md](../../deviations.md). Then it compares the numbers typed in sentences, here and on the pages, with new ones, and prints those to correct by hand. It also names the numbers it can't renew, because they need the recordings. Values from papers stay as they are.
