import { AudioEngine } from './audioEngine';
import {
  dbToLinear, findOverallPeak, detectF0, medianPitch, pitchSpreadCents, roomNoise,
} from './pitchDetection';

export interface PitchReading {
  f0: number | null;
  confidence: number;
  timestamp: number;
  isCalibrating: boolean;
}

const FRAME_MS = 33;
const FFT_SIZE = 32768;
const SMOOTHING = 0.65;
/** The analyser first fills up; then the room is listened to for a few spells. In time, not frames: a slow computer takes fewer. */
const FILL_MS = 1000;
const NOISE_SPELL_MS = 500;
const NOISE_SPELLS = 4;
const NOISE_MARGIN = 1.2;
const PITCH_HISTORY_SIZE = 5;
const GATE_DB = -78;
const LOWEST_HZ = 27.5;   // A0
const HIGHEST_HZ = 4200;  // above C8

export class PitchDetector {
  private engine: AudioEngine;
  private analyser: AnalyserNode | null = null;
  private timer: ReturnType<typeof setInterval> | null = null;
  private _isRunning = false;

  /** The room; null while it is being listened to. */
  private noiseProfile: Float32Array | null = null;

  // Pitch smoothing
  private pitchHistory: number[] = [];

  // Target hint — set externally when user selects a note
  private targetHintHz: number | null = null;

  constructor(engine: AudioEngine) {
    this.engine = engine;
  }

  setTargetHz(hz: number | null) {
    this.targetHintHz = hz;
  }

  start(onReading: (r: PitchReading) => void): void {
    if (this._isRunning) return;

    this.analyser = this.engine.ctx.createAnalyser();
    this.analyser.fftSize = FFT_SIZE;
    this.analyser.smoothingTimeConstant = SMOOTHING;
    this.engine.addNode(this.analyser);
    this._isRunning = true;

    const numBins = this.analyser.frequencyBinCount; // FFT_SIZE / 2
    const fftBuf = new Float32Array(numBins);
    const startedAt = performance.now();
    // A recording is not a room, and the note in it starts at once.
    if (this.engine.input === null) this.noiseProfile = new Float32Array(numBins);
    const spells = Array.from({ length: NOISE_SPELLS }, () => ({ sum: new Float64Array(numBins), frames: 0 }));

    this.timer = setInterval(() => {
      if (!this.analyser) return;
      const sampleRate = this.engine.ctx.sampleRate;

      this.analyser.getFloatFrequencyData(fftBuf);
      const linBuf = dbToLinear(fftBuf);
      const overallPeak = findOverallPeak(fftBuf);

      // --- Noise calibration ---
      if (!this.noiseProfile) {
        const now = performance.now();
        const passed = now - startedAt - FILL_MS;
        if (passed >= 0) {
          const due = Math.min(Math.floor(passed / NOISE_SPELL_MS), NOISE_SPELLS - 1);
          // A very slow computer may miss a spell: then it takes longer.
          const missed = spells.findIndex((s) => s.frames === 0);
          const spell = spells[missed !== -1 && missed < due ? missed : due];
          spell.frames++;
          for (let i = 0; i < numBins; i++) spell.sum[i] += linBuf[i];
        }
        const done = passed >= NOISE_SPELLS * NOISE_SPELL_MS && spells.every((s) => s.frames > 0);
        if (done) this.noiseProfile = roomNoise(spells.map(({ sum, frames }) => sum.map((v) => (v / frames) * NOISE_MARGIN)));
        // The last frame ends the calibration by itself: the next ones may hear nothing and report nothing.
        onReading({ f0: null, confidence: 0, timestamp: now, isCalibrating: !done });
        return;
      }

      // --- Wiener noise filter ---
      const cleanBuf = new Float32Array(numBins);
      for (let i = 0; i < numBins; i++) {
        const x = linBuf[i];
        const n = this.noiseProfile[i];
        const s = Math.max(0, x - n);
        const wiener = s / (s + n + 1e-12);
        cleanBuf[i] = x * wiener;
      }

      // --- Hard gate ---
      if (overallPeak < GATE_DB) {
        this.pitchHistory = [];
        onReading({ f0: null, confidence: 0, timestamp: performance.now(), isCalibrating: false });
        return;
      }

      // --- Pitch detection: target hint first, HPS fallback ---
      const detectedHz = detectF0(cleanBuf, numBins, sampleRate, this.targetHintHz, LOWEST_HZ, HIGHEST_HZ);

      if (detectedHz === null) {
        // HPS failed this frame but signal present — hold last reading
        return;
      }

      // --- Median smoothing ---
      this.pitchHistory.push(detectedHz);
      if (this.pitchHistory.length > PITCH_HISTORY_SIZE) this.pitchHistory.shift();
      const smoothedHz = medianPitch(this.pitchHistory);
      const spread = pitchSpreadCents(this.pitchHistory);
      const isStable = spread < 5;

      // Confidence: distance above gate, scaled by stability
      const confidence = Math.min(1, (overallPeak - GATE_DB) / 40) * (isStable ? 1 : 0.5);

      onReading({ f0: smoothedHz, confidence, timestamp: performance.now(), isCalibrating: false });
    }, FRAME_MS);
  }

  stop(): void {
    if (!this._isRunning) return;
    this._isRunning = false;
    if (this.timer !== null) { clearInterval(this.timer); this.timer = null; }
    if (this.analyser) {
      this.engine.removeNode(this.analyser);
      this.analyser.disconnect();
      this.analyser = null;
    }
    // Reset calibration state so next start recalibrates
    this.noiseProfile = null;
    this.pitchHistory = [];
  }
}
