import { useEffect, useState } from 'react';
import type { AudioEngine } from '../audioEngine';
import { midiToEtFreq } from '../../utils/midi';
import { ANALYSIS_WINDOW_S, PITCH } from './settings';
import type { LiveFit } from './liveFit';
import type { PitchFit } from './measurePitch';
import { createPitchRunner } from './pitchRunner';
import { RollingBuffer, stillSounding } from './rollingBuffer';

/** How often a new measurement starts (a few per second; the next one waits for the one in progress). */
export const MEASURE_EVERY_MS = 400;
/** The newest audio that must still be sounding for a reading to count. */
const RECENT_S = 0.3;
/** A reading is dropped when no new one has come for this long. */
export const STALE_MS = 1600;

/**
 * The engine's own measurement of the sounding note, live: f0 (the model fundamental) and B from the last
 * ANALYSIS_WINDOW_S seconds of the input, measured a few times a second in a worker. Same code path as the
 * analysis of a recording (measurePitch, PIT-05/06), so the live number and the stored one agree.
 * Null when nothing is sounding, the note has no partial series, or `active` is false.
 */
export function useEnginePitch(
  engine: AudioEngine | null, midi: number | null, active: boolean,
  /** A change (another string of the same note) empties the buffer and starts again. */
  resetKey = '',
  /** The B this piano has at this key (features/tune/keyB.ts); null: the general prior. */
  keyB: number | null = null,
): LiveFit | null {
  const [state, setState] = useState<{ key: string; fit: LiveFit | null }>({ key: resetKey, fit: null });

  useEffect(() => {
    const setFit = (fit: LiveFit | null) => setState({ key: resetKey, fit });
    if (!engine || midi === null || !active) {
      setFit(null);
      return;
    }
    const sr = engine.ctx.sampleRate;
    const f0Et = midiToEtFreq(midi);
    const buffer = new RollingBuffer(Math.ceil(ANALYSIS_WINDOW_S * sr));
    const processor = engine.ctx.createScriptProcessor(4096, 1, 1);
    processor.onaudioprocess = (e) => buffer.push(e.inputBuffer.getChannelData(0));
    engine.addNode(processor);
    processor.connect(engine.ctx.destination);   // its output is silence; it only runs while connected
    const runner = createPitchRunner();
    let busy = false;
    let lastGood = 0;
    let disposed = false;

    const timer = setInterval(() => {
      if (busy) return;
      const minSamples = Math.ceil(PITCH.windowS * sr);
      if (buffer.length < minSamples) return;
      const samples = buffer.latest();
      if (!stillSounding(samples, Math.ceil(RECENT_S * sr))) {
        if (performance.now() - lastGood > STALE_MS) setFit(null);
        return;
      }
      busy = true;
      void runner.measure(samples, sr, f0Et, keyB).then((result) => {
        busy = false;
        if (disposed) return;
        if (result.status === 'ok') { lastGood = performance.now(); setFit(result); }
        else if (performance.now() - lastGood > STALE_MS) setFit(null);
      });
    }, MEASURE_EVERY_MS);

    return () => {
      disposed = true;
      clearInterval(timer);
      processor.onaudioprocess = null;
      engine.removeNode(processor);
      try { processor.disconnect(); } catch { /* not connected */ }
      runner.dispose();
      setFit(null);
    };
  }, [engine, midi, active, resetKey, keyB]);

  // Never a fit of another string.
  return state.key === resetKey ? state.fit : null;
}

/** The +- of the fit's f0 in cents, as the server gives it for a recording (PIT-09); null when it could not be told. */
export function marginCents(fit: PitchFit): number | null {
  const sigma = fit.f0SigmaCents;
  return sigma !== null && Number.isFinite(sigma) && sigma > 0 ? PITCH.bPriorBandSigmas * sigma : null;
}

/** Cents of the measured f0 from the target pitch, or null without a reading. */
export function centsFromTarget(fit: PitchFit | null, targetHz: number | null): number | null {
  return fit?.f0Hz != null && targetHz !== null ? 1200 * Math.log2(fit.f0Hz / targetHz) : null;
}
