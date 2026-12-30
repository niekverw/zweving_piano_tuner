# Calibrating the tuning methods

Every number that decides what the engine measures or how a curve is made is in `backend/engine/settings.py`, with its
source: a paper, or our own choice and its entry in `docs/deviations.md`. The group `modelled_b` is imported there from
`backend/engine/zweving_curve.py`, which also works without the app. Only change a setting if you have evidence: the scorecard below.

## Change a setting

Do not edit `settings.py` to try something. Make a **profile**: a file in `backend/profiles/` with only what differs, and why.

```json
{
  "description": "Stiffer smoothing for the Smith upright",
  "overrides": {
    "railsback.w_smooth": {"value": 0.02, "reason": "bass octave equations are missing, curve wobbled"}
  }
}
```

* The key is `group.setting`. Groups: `measurement`, `quality`; one per method: `railsback`, `cri_intervals`, `ept`
  (Entropy Piano Tuner), `szwajcowski2020`, `modelled_b`; and `tuning`, shared by all methods.
* For `modelled_b`, `"preset": "wide"` instead of a `"value"` takes the value of that preset in `zweving_curve.py`.
* Every override needs a reason. An unknown key or a value of the wrong type is an error.
* `default.json` has no overrides. `example_high_bass_B.json` only shows the format; it is not advice.
* The app stores a 12-character hash of the settings with each analysis result and tuning run, with the profile name and
  the engine version (git short sha). A tuning run also stores the full settings.

To make a profile the new normal, put its overrides into `default.json`. Earlier results are then shown as out of date
(`out_of_date`) until they are redone.

## Compare a profile with the default

```
cd backend
venv/bin/python -m evaluation.calibrate --profile my_profile            # against `default`
venv/bin/python -m evaluation.calibrate --profile my_profile --baseline other_profile --sets synth_clean,iowa
venv/bin/python -m evaluation.calibrate --profile default --sweep railsback.w_smooth=0.005,0.01,0.02
```

It runs on every set it finds: the synthetic pianos, Iowa (and its shifted copies) under `data/samples/`, and every
exported real session (see below). `--skip-entropy` skips the slow entropy methods; `--jobs` uses more than one process.
Results go to `data/samples/results/calibration/<profile>_vs_<baseline>/`.

Measurements are cached per WAV content and measurement settings, tuning results per measurement and that method's
settings. So a change or sweep of a tuning setting measures nothing again.

`python -m evaluation.modelled_b_eval` compares `modelled_b` with railsback_best / railsback_pfd from the cached measurements.

## Compare with published values

`venv/bin/python -m evaluation.published --rwc <folder RWC-I> --iowa <folder with Piano.ff.*.aiff>` measures four grand pianos whose stiffness (B) others published, and prints per part of the keyboard how far ours is from theirs: typical and largest difference, and the keys without a value. Run it before and after a change to the measurement (about 3 minutes). The published values are in `backend/evaluation/published_b.csv`, with source and reading error. The recordings aren't in the repository; the script says where to get them and which are missing. A difference within the reading error is a tie.

## Read the scorecard (`scorecard.md`; `scorecard.json` has everything)

* **Verdict**: how many metrics got better, worse, or stayed within noise, for the calibration and the holdout sets.
* **Warning**: the change helps the calibration sets but hurts the holdout sets. You are probably fitting your settings to
  those pianos. Do not accept it without looking at the holdout rows.
* **Per-note failures**: notes that failed only with the profile (new) or only with the baseline (fixed). Look at these
  before the averages.
* **Per set**: only the metrics that moved more than the noise threshold. Every metric is an error or a failure rate, so
  lower is better.
* **Noise**: thresholds per kind of metric are in `backend/evaluation/calibration_sets.json` (`noise`). The entropy
  methods are random; a move smaller than the threshold means nothing.
* **Sweep** (`sweep_<setting>.md`): one row per value, compared with the baseline, with the metrics that move most.

| Metric | Meaning |
|---|---|
| `f0_median_c` | pitch error in cents (synthetic sets only, where the truth is known) |
| `pfd_B_fail_rate`, `suspect_rate` | how often B failed; how many notes are flagged suspect |
| `railsback_best.ref2:1_rms_c` | distance of the curve from the ideal 2:1 curve |
| `railsback_best.second_diff_c` | how bumpy the curve is |
| `partial1_inconsistency_median_c` / `_p90_c` | model first partial vs the FFT peak of partial 1, 0 = agree (Iowa and real sessions) |
| `f0_sigma_median_c` | the stated f0 uncertainty (same sets) |
| `<method>.octave_mismatch_c` | rms octave beat of the curve, using the measured B (same sets) |
| `<method>.extrapolated_n` / `.excluded_n` | keys the curve has no measurement for (same sets) |

Sets without known truth (Iowa, real pianos) only have the metrics that need no truth.

`calibration_sets.json` also says which set is `calibration` and which is `holdout` (first matching pattern wins; sets
not listed are `calibration`). Keep at least one real piano as holdout, and never use it to choose settings.

## Add a newly recorded piano

1. Record and analyse it in the app.
2. Export it (read-only: only GET requests to the running app):
   `venv/bin/python -m evaluation.export_session --list`, then
   `venv/bin/python -m evaluation.export_session --session 7`.
   This writes `<id>_<name>/note_NNN.wav` and `session.json` to `data/samples/sessions` (change it with `--out` or
   `PIANO_SESSIONS_DIR`). Use `--base-url` if the app is not on `http://localhost:5180`.
3. The set is called `session_<id>_<name>` and is `calibration`, unless a line in `calibration_sets.json` makes it `holdout`.
4. Run calibrate as above.
