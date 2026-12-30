"""
AnalysisEngine — single entry point for all piano analysis.
Per-note analysis, and the entry points of the tuning methods that need the recordings.
"""

import time
import numpy as np
import soundfile as sf
import librosa
from scipy.signal import butter, sosfilt
from .models import NoteAnalysis, TuningResult
from .inharmonicity import estimate_inharmonicity  # PFD
from .pitch import measure_pitch, octave_heard
from .quality import evaluate_quality, key_name, summarize
from .unison import unison_split_cents
from .joint_inharmonicity import measure_joint    # Joint NMF
from .entropy import run_entropy_method
from .methods import ENTROPY_METHODS
from . import cri
from .tuning_report import reason
from .b_select import select_b, b_reasons
from .railsback import railsback_solve
from .settings import Settings, MeasurementSettings, DEFAULT_SETTINGS, METHOD_GROUPS, b_is_valid, b_plausible

_M = MeasurementSettings()


def pyin_difference_cents(pyin_f0: float, f0_hz: float, f0_et: float, partials_hz, amplitudes, st: Settings) -> float:
    """How far pYIN's pitch is from the nearest it could read on a string with these partials (Q-03).

    pYIN looks for the period after which the sound repeats.  The partials of a stiff string are not whole multiples of one
    pitch, so no period fits them all; the best one suits the loudest partials and is shorter than that of f0.  The misfit of a
    period t is what pYIN's difference function gives for these partials: the mean of 1 - cos(2 pi f t), weighted by power."""
    m = st.measurement
    t = np.linspace(1.0 / (m.pyin_fmax_factor * f0_et), 1.0 / (m.pyin_fmin_factor * f0_et), 4000)
    power = np.square(amplitudes)
    misfit = power @ (1.0 - np.cos(2.0 * np.pi * np.outer(partials_hz, t))) / power.sum()
    dips = 1 + np.flatnonzero((misfit[1:-1] < misfit[:-2]) & (misfit[1:-1] <= misfit[2:]))
    good = dips[misfit[dips] <= misfit[dips].min(initial=np.inf) + st.quality.pyin_dip_margin]
    return min((float(1200 * np.log2(pyin_f0 / f)) for f in (f0_hz, *(1.0 / t[good]))), key=abs)


class AnalysisEngine:
    """Every method that uses a tunable number takes an optional `settings` (engine.settings.Settings); without
    it the engine's own `self.settings` (default: DEFAULT_SETTINGS = the behaviour before settings existed)."""
    SR_TARGET = 44100

    def __init__(self, settings: Settings | None = None):
        self.settings = settings or DEFAULT_SETTINGS

    def load_audio(self, wav_path: str) -> tuple[np.ndarray, int]:
        """Load WAV, convert to mono, resample to SR_TARGET if needed."""
        audio, sr = sf.read(wav_path)
        if audio.ndim > 1:
            audio = audio.mean(axis=1)
        if sr != self.SR_TARGET:
            audio = librosa.resample(audio, orig_sr=sr, target_sr=self.SR_TARGET)
        return audio, self.SR_TARGET

    def detect_onset(self, audio: np.ndarray, sr: int) -> int:
        """Return sample index of first onset. Falls back to 0."""
        hop = 512
        frames = librosa.onset.onset_detect(y=audio, sr=sr, hop_length=hop, backtrack=True)
        if len(frames) == 0:
            return 0
        return int(librosa.frames_to_samples(frames[0], hop_length=hop))

    def extract_analysis_segment(self, audio: np.ndarray, sr: int, onset: int | None = None,
                                 settings: Settings | None = None) -> np.ndarray:
        """Skip attack transient, return quasi-steady-state window.  `onset` (sample index) may be passed to
        avoid running the onset detector a second time."""
        m = (settings or self.settings).measurement
        if onset is None:
            onset = self.detect_onset(audio, sr)
        skip = onset + int(m.onset_skip_ms * sr / 1000)
        length = int(m.analysis_window_s * sr)
        segment = audio[skip: skip + length]
        if len(segment) < length // 2:
            segment = audio[onset: onset + length]  # fallback: start at onset
        return segment

    def estimate_snr(self, audio: np.ndarray, onset_sample: int, sr: int, settings: Settings | None = None):
        """SNR (dB) of the first 2 s after the onset against the 0.5 s BEFORE the onset.  Returns None when there
        is no usable pre-onset reference (onset within 100 ms of the start): the old fallback used the last 10% of
        the recording, i.e. the note's own decaying tail, as 'noise'."""
        m = (settings or self.settings).measurement
        if onset_sample <= int(m.min_pre_onset_s * sr):
            return None
        noise = audio[max(0, onset_sample - int(m.noise_reference_s * sr)):onset_sample]
        signal_rms = float(np.sqrt(np.mean(audio[onset_sample:][:int(m.analysis_window_s * sr)] ** 2)))
        noise_rms = float(np.sqrt(np.mean(noise ** 2))) + 1e-12
        return float(20 * np.log10(max(signal_rms, 1e-12) / noise_rms))

    def midi_to_et_freq(self, midi: int, a4: float = 440.0) -> float:
        return a4 * 2.0 ** ((midi - 69) / 12.0)

    def highpass_bass(self, segment: np.ndarray, sr: int, f0_et: float) -> np.ndarray:
        """Apply a gentle high-pass filter for bass notes (f0 < 200 Hz).
        Cutoff is set to ~half of f0_et, floored at 20 Hz, so it clears
        rumble and hum without touching the fundamental."""
        if f0_et >= 200.0:
            return segment
        cutoff = max(20.0, f0_et * 0.5)
        sos = butter(4, cutoff, btype='high', fs=sr, output='sos')
        return sosfilt(sos, segment)

    def analyze_note(self, wav_path: str, midi_note: int, settings: Settings | None = None) -> NoteAnalysis:
        """Per-note analysis.  f0 is the MODEL FUNDAMENTAL (see engine/pitch.py).  Anything that could not be
        measured is None (never the expected pitch, 0.0, 999 or 1e-12)."""
        t_start = time.perf_counter()
        st = settings or self.settings
        m = st.measurement
        audio, sr = self.load_audio(wav_path)
        onset_sample = self.detect_onset(audio, sr)
        segment = self.extract_analysis_segment(audio, sr, onset=onset_sample, settings=st)
        snr = self.estimate_snr(audio, onset_sample, sr, settings=st)
        f0_et = self.midi_to_et_freq(midi_note)
        k_max = max(m.partials_min, min(m.partials_max, int(m.partials_ceiling_hz / f0_et)))

        # 1. pitch: partial-series fit (replaces pYIN-on-a-grid as the measurement)
        pit = measure_pitch(segment, sr, f0_et, settings=m)
        f0_hz = pit.f0_hz

        # 2. pYIN only as an independent cross-check / voiced ratio (adaptive frame so bass notes can be voiced)
        pyin_f0, voiced_ratio = self._pyin_crosscheck(segment, sr, f0_et, m)

        # 3. PFD B, seeded with the FITTED first partial (not "the strongest peak near ET"; nor the measured partial 1, PIT-08)
        B_pfd, b_ok, pfd_info = None, False, {}
        if f0_hz is not None:
            try:
                B_raw, f1_pfd, _D, b_ok = estimate_inharmonicity(
                    segment, sr, f_min=f0_et * m.pfd_f_min_factor, f_max=f0_et * m.pfd_f_max_factor, k_max=k_max, refine=False,
                    f1_hint=pit.f1_model_hz or f0_hz, min_partials=m.pfd_min_partials,
                    max_residual_cents=m.pfd_max_residual_cents)
                pfd_info = dict(getattr(estimate_inharmonicity, "last_info", {}))
                B_pfd = float(B_raw) if (b_ok and b_is_valid(B_raw, m)) else None
                if B_pfd is not None and pit.B is not None and max(B_pfd, pit.B) / min(B_pfd, pit.B) > m.pfd_fit_agreement_ratio:
                    # a PFD result that looks converged but disagrees by more than a factor 2 with the independent
                    # partial-series fit is treated as failed (PFD at C7 returned its start value 1e-4 for B=1e-2)
                    pfd_info["rejected"] = f"B_pfd={B_pfd:.2e} vs partial-fit B={pit.B:.2e}"
                    B_pfd, b_ok = None, False
            except Exception as e:  # noqa: BLE001
                pfd_info = {"error": f"{type(e).__name__}: {e}"}

        # PFD failed or was rejected: use the partial-series fit's B when it rests on enough partials with a small
        # residual (on real piano notes PFD's own residual is often 10-45 cents because it matches wrong peaks).
        # The source is recorded in B_source and stored in algorithm_B.
        # Confidence (real-data evidence, docs/deviations.md PIT-04): B from >=6 partials is "high"; from 4-5 partials
        # "low" (usable, noisier); from 3 or fewer partials NO B is returned (it was biased by a factor ~2).
        B_source = "pfd" if B_pfd is not None else None
        b_confidence = "high" if B_pfd is not None else None
        if B_pfd is None and pit.B is not None and pit.n_partials >= m.fit_b_min_partials and (pit.residual_rms_cents or 99) <= m.fit_b_max_residual_cents:
            B_pfd, B_source = float(pit.B), "partial_fit"
            b_confidence = "high" if pit.n_partials >= m.fit_b_high_confidence_partials else "low"

        # 4. partials / amplitudes from the fitted model
        partials_hz, partials_amp = [], []
        if f0_hz is not None:
            Bm = pit.B or pit.B_assumed or 0.0      # an assumed B only shapes the partial list, it is never stored as B
            ns = np.arange(1, k_max + 1)
            partials_hz = [float(x) for x in ns * f0_hz * np.sqrt(1.0 + Bm * ns ** 2)]
            partials_amp = self._estimate_partial_amplitudes(segment, sr, partials_hz, f0_hz, m)

        onset_s = float(onset_sample / sr)
        duration_s = float(len(segment) / sr)
        n_fft_peak = 2 ** int(np.ceil(np.log2(max(len(segment), 2))))
        spectrum_peak = np.abs(np.fft.rfft(segment, n=n_fft_peak))
        fft_peak_hz = float(np.fft.rfftfreq(n_fft_peak, d=1.0 / sr)[np.argmax(spectrum_peak)])
        noise_floor_db = None
        if onset_sample > int(m.min_pre_onset_s * sr):
            ref = audio[max(0, onset_sample - int(m.noise_reference_s * sr)):onset_sample]
            noise_floor_db = float(20 * np.log10(np.sqrt(np.mean(ref ** 2)) + 1e-12))

        # decay time constant of the RMS envelope; None when the envelope does not fall
        decay_tau = None
        rms = librosa.feature.rms(y=segment, frame_length=2048, hop_length=512)[0] + 1e-12
        if len(rms) >= 4:
            slope = np.polyfit(np.arange(len(rms)) * 512 / sr, np.log(rms), 1)[0]
            if slope < -1e-6:
                decay_tau = float(-1.0 / slope)
        centroid = float(np.mean(librosa.feature.spectral_centroid(y=segment, sr=sr)))

        # 5. Joint NMF, a second estimate of B and f0; None where it can't leave its start, the partial fit (NMF-05)
        f0_j, B_j, p_hz_j, p_amp_j, b_j_ok = None, None, [], [], False
        if f0_hz is not None and pit.B is not None:
            try:
                joint = measure_joint(segment, sr, f0_hz, pit.B, k_max, m)
            except Exception:  # noqa: BLE001
                joint = None                       # a failing second estimate doesn't cost the note its pitch
            if joint is not None and b_is_valid(joint[1], m):
                f0_j, B_j, p_hz_j, p_amp_j, b_j_ok = joint[0], joint[1], joint[2].tolist(), joint[3].tolist(), True

        # 6. quality
        split = unison_split_cents(segment, sr, f0_hz, pit.B or pit.B_assumed, st.quality) if f0_hz else None
        level_dbfs = float(20 * np.log10(np.sqrt(np.mean(segment ** 2)) + 1e-12))
        qm = {"midi": midi_note, "pitch_ok": pit.status == "ok", "n_partials": pit.n_partials,
              "strongest_prominence_db": max(pit.partials_prominence_db, default=0.0),
              "coverage": pit.coverage, "explained": pit.explained_weight, "cents": pit.cents_deviation,
              "pyin_diff_cents": (pyin_difference_cents(pyin_f0, f0_hz, f0_et, partials_hz, partials_amp, st)
                                  if (pyin_f0 and f0_hz and voiced_ratio >= st.quality.pyin_min_voiced_ratio) else None),
              "octave_heard": octave_heard(segment, sr, f0_et, pit, m), "snr_db": snr, "level_dbfs": level_dbfs}
        checks = evaluate_quality(qm, st.quality)
        suspect, reasons = summarize(checks)

        return NoteAnalysis(
            midi_note=midi_note, f0_et_hz=f0_et, f0_hz=f0_hz, cents_deviation=pit.cents_deviation, f1_hz=pit.f1_hz,
            f0_sigma_cents=pit.f0_sigma_cents,
            f0_estimated=pit.f0_estimated if f0_hz is not None else None, B=B_pfd, b_confidence=b_confidence, b_pfd_converged=bool(b_ok), pfd_info=pfd_info,
            B_fit=pit.B, B_assumed=pit.B_assumed, B_joint=B_j, b_joint_valid=b_j_ok, f0_hz_joint=f0_j,
            partials_hz=partials_hz, partials_amplitude=partials_amp,
            partials_hz_joint=p_hz_j, partials_amplitude_joint=p_amp_j,
            snr_db=snr, onset_s=onset_s, duration_s=duration_s, pyin_voiced_ratio=voiced_ratio, pyin_f0_hz=pyin_f0,
            B_source=B_source, f0_confidence=voiced_ratio, fft_peak_hz=fft_peak_hz, noise_floor_db=noise_floor_db,
            decay_tau_s=decay_tau, spectral_centroid_hz=centroid,
            stretch_factor=(f0_hz / f0_et if f0_hz else None), pitch=pit, checks=checks, suspect=suspect,
            suspect_reasons=reasons, unison_split_cents=split, seconds=time.perf_counter() - t_start)

    def _pyin_crosscheck(self, segment: np.ndarray, sr: int, f0_et: float, m: MeasurementSettings = _M):
        """pYIN as an independent estimator (NOT the measurement).  frame_length covers >= 2.5 periods of the
        lowest allowed pitch (the fixed 4096 was shorter than two periods below ~21 Hz-equivalents)."""
        fmin, fmax = f0_et * m.pyin_fmin_factor, f0_et * m.pyin_fmax_factor
        frame = int(2 ** np.ceil(np.log2(2.5 * sr / fmin)))
        seg = self.highpass_bass(segment, sr, f0_et)
        try:
            f0_track, voiced_flag, _ = librosa.pyin(seg, sr=sr, fmin=fmin, fmax=min(fmax, sr / 4), frame_length=frame,
                                                    hop_length=1024, resolution=0.05)
        except Exception:  # noqa: BLE001
            return None, 0.0
        voiced = f0_track[voiced_flag]
        ratio = float(len(voiced) / len(f0_track)) if len(f0_track) else 0.0
        return (float(np.median(voiced)) if len(voiced) else None), ratio

    def _estimate_partial_amplitudes(self, segment: np.ndarray, sr: int,
                                      partials_hz: list[float], f0_hz: float = 0.0,
                                      m: MeasurementSettings = _M) -> list[float]:
        """Estimate amplitude at each partial frequency via windowed FFT peak."""
        n_fft = 2 ** int(np.ceil(np.log2(len(segment))))
        win = np.hanning(len(segment))
        spectrum = np.abs(np.fft.rfft(segment * win, n=n_fft))
        freqs = np.fft.rfftfreq(n_fft, d=1.0 / sr)
        amps = []
        for fp in partials_hz:
            # Search within +-amplitude_search_fraction of the expected partial frequency
            half = min(m.amplitude_search_fraction * fp, m.amplitude_search_f0_fraction * f0_hz) if f0_hz else m.amplitude_search_fraction * fp
            mask = (freqs >= fp - half) & (freqs <= fp + half)
            if mask.any():
                amps.append(float(np.max(spectrum[mask])))
            else:
                amps.append(0.0)
        # Normalize to max=1
        max_amp = max(amps) if max(amps) > 0 else 1.0
        return [a / max_amp for a in amps]

    def optimize_tuning_from_paths(self, wav_paths: dict[int, str], algorithm: str = 'entropy',
                                    f0_cents: dict[int, float | None] | None = None,
                                    seed: int | None = None, max_iterations: int | None = None,
                                    settings: Settings | None = None,
                                    doubtful: dict[int, str] | None = None,
                                    b_values: dict[int, float | None] | None = None) -> TuningResult:
        """The two entropy methods (engine/entropy.py; each follows its own source).  All return the deviation of the model
        fundamental f0 from ET.

        f0_cents: {midi: measured f0 deviation in cents} (e.g. stored analysis results); a missing key is measured here.
        b_values: {midi: B}.  `entropy_ept` measures pitch and B itself, as the program does; there b_values only turn its
        first-partial pitches into f0."""
        st = settings or self.settings
        if algorithm == 'cri':
            result, _ = self.optimize_tuning_from_paths_cri(wav_paths, b_values, settings=st, doubtful=doubtful, f0_cents=f0_cents)
            return result
        if algorithm not in ENTROPY_METHODS:
            if algorithm in ('railsback_pfd', 'railsback_nmf', 'railsback_best'):
                raise ValueError(f"Algorithm '{algorithm}' requires stored B values; "
                                 "call optimize_tuning_from_paths_railsback() instead.")
            raise ValueError(f"Unknown algorithm: {algorithm}")
        empty = [m for m in sorted(wav_paths) if sf.info(wav_paths[m]).frames == 0]
        if empty:
            raise ValueError(
                f"Empty recordings ({', '.join(key_name(m) for m in empty)}): record these notes again.")
        doubtful = doubtful or {}
        cents = {m: (f0_cents or {}).get(m) for m in wav_paths}
        if algorithm != "entropy_ept":
            for m in sorted(wav_paths):
                if cents[m] is None and not (st.tuning.exclude_doubtful and m in doubtful):
                    audio, sr = self.load_audio(wav_paths[m])
                    cents[m] = measure_pitch(self.extract_analysis_segment(audio, sr, settings=st), sr, self.midi_to_et_freq(m),
                                             settings=st.measurement).cents_deviation
        B = {m: v for m, v in (b_values or {}).items() if v and b_plausible(v, m, st.measurement, st.tuning)
             and not (st.tuning.exclude_doubtful and m in doubtful)}                 # TUN-01
        group = getattr(st, METHOD_GROUPS[algorithm][0])
        return run_entropy_method(algorithm, wav_paths, cents, B, doubtful, group.seed if seed is None else seed, max_iterations, st)

    def optimize_tuning_from_paths_railsback(
        self,
        wav_paths: dict[int, str],
        algorithm: str,
        b_pfd: dict[int, float | None],
        b_nmf: dict[int, float | None],
        b_confidence: dict[int, str | None] | None = None,
        settings: Settings | None = None,
        doubtful: dict[int, str] | None = None,
    ) -> TuningResult:
        """Railsback 2:1 stretch from stored B values (no WAV re-analysis), see engine/railsback.py.

        railsback_pfd / railsback_nmf use only that estimator's valid B.  railsback_best (our rule): the geometric
        mean when both are valid AND agree within a factor 1.5, otherwise the PFD value (NMF is known to fail in the
        bass, PFD validated on synthetic notes), else whichever is valid, else None (no equation for that note)."""
        st = settings or self.settings
        midis = sorted(wav_paths)
        excluded = [m for m in midis if st.tuning.exclude_doubtful and m in (doubtful or {})]
        if algorithm not in ("railsback_pfd", "railsback_nmf", "railsback_best"):
            raise ValueError(f"Unknown railsback variant: {algorithm}")
        sel = select_b(b_pfd, b_nmf, midis, st, algorithm.split("_", 1)[1], doubtful)     # engine/b_select.py: the one B rule
        bv, rejected = sel.values, sel.rejected
        # confidence of the B each note's equation rests on: that of the PFD/partial-fit B (NMF B has no partial
        # count -> unknown); a geometric mean is only as good as its weaker input
        conf: dict[int, str] = {}
        for m in midis:
            c = (b_confidence or {}).get(m)
            if bv.get(m) and c and algorithm != 'railsback_nmf':
                conf[m] = c
        r = railsback_solve(bv, b_confidence=conf, settings=st.railsback, measurement=st.measurement, tuning=st.tuning)
        notes = dict(r.notes)
        for m in set(rejected) | set(sel.outliers):
            notes[m] = notes.get(m, []) + b_reasons(sel, m)
        for m in excluded:
            notes[m] = [reason("doubtful_recording")]
        return TuningResult(algorithm=algorithm, deviations=r.deviations, used=r.used, filled=r.filled,
                            excluded=excluded, notes=notes,
                            info={"extrapolated": r.extrapolated, "anchor": r.anchor,
                                  "max_octave_residual_cents": r.max_octave_residual_cents,
                                  "b_confidence": {int(k): v for k, v in r.b_confidence.items()},
                                  "low_confidence": r.low_confidence, "rejected_b": rejected,
                                  "outlier_b": {int(k): v[0] for k, v in sel.outliers.items()}})

    def optimize_tuning_from_paths_cri(self, wav_paths: dict[int, str], b_values: dict[int, float] | None = None,
                                       settings: Settings | None = None, doubtful: dict[int, str] | None = None,
                                       f0_cents: dict[int, float] | None = None) -> tuple[TuningResult, dict]:
        """MAT + CRI as published (engine/cri.py, CRI-05).  b_values: stored B, used only for a note where MAT fails (it is then
        listed in `filled`).  f0_cents: the measured pitch, MAT's rough first estimate (ET where it is missing).
        Returns (result, per_note) with per_note[midi] = {"f0_mat", "B_mat", "partials"}."""
        st = settings or self.settings
        skip = {m for m in (doubtful or {}) if m in wav_paths} if st.tuning.exclude_doubtful else set()

        def load(m):
            audio, sr = self.load_audio(wav_paths[m])
            return self.extract_analysis_segment(audio, sr, settings=st), sr

        start = {m: self.midi_to_et_freq(m) * 2.0 ** (c / 1200.0) for m, c in (f0_cents or {}).items() if c is not None}
        dev, per_note, filled, notes = cri.tune(load, list(wav_paths), start, b_values or {}, skip, st.cri_intervals,
                                                st.measurement, st.tuning)
        res = TuningResult(algorithm='cri', deviations=dev, filled=filled, used=[m for m in dev if m not in filled],
                           notes={**notes, **{m: [reason("doubtful_recording")] for m in skip}},
                           excluded=[m for m in sorted(wav_paths) if m not in dev])
        return res, per_note
