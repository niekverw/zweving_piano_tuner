import { useRef } from 'react';
import { useSessionStore } from '../../stores/session';
import { useSettings } from '../../stores/settings';
import { usePitchDetector } from '../../audio/usePitchDetector';
import { useRecordingPlayback } from '../../audio/useRecordingPlayback';
import { centsFromTarget, marginCents, useEnginePitch } from '../../audio/enginePitch/useEnginePitch';
import type { AudioEngine } from '../../audio/audioEngine';
import { centsBetween } from '../../utils/cents';
import { useGuidance } from './useGuidance';
import { keyB } from './keyB';
import { hasValidReading } from './guidance';
import { useSmoothedCents } from './useSmoothedCents';
import { useFreshString } from './useFreshString';
import type { Step } from '../../shared/strings';
import { usePianoA4 } from '../../shared/pianoPitch';

/**
 * Everything heard live (from the microphone or a playback) and the one verdict on it: the guidance. It belongs to one
 * note and string: on a change, nothing heard before is used again.
 */
export function useLiveTuning(step: Step | null, engine: AudioEngine | null, isRunning: boolean, targetHz: number | null) {
  const midi = step?.midi ?? null;
  const key = step ? `${step.midi}:${step.string}` : '';
  const analysisResults = useSessionStore((s) => s.analysisResults);
  const confidenceThreshold = useSettings((s) => s.sensitivityThreshold);
  const a4 = usePianoA4();
  const analysis = midi !== null ? analysisResults[midi] ?? null : null;
  const runs = useSessionStore((s) => s.tuningRuns);
  const doubtful = useSessionStore((s) => midi !== null && s.keyStatuses[midi] === 'suspect');
  const pianoB = midi !== null ? keyB(midi, runs, doubtful ? null : analysis) : null;

  const micReading = usePitchDetector(engine, targetHz);
  const { isPlaying, playbackEngine } = useRecordingPlayback();
  const playbackReading = usePitchDetector(playbackEngine, targetHz);

  const reading = isPlaying ? playbackReading : micReading;
  const active = isRunning || isPlaying;
  // False while the string before may still be all that sounds.
  const fresh = useFreshString(isPlaying ? null : engine, step);

  const since = useRef({ key, ms: 0 });
  if (since.current.key !== key) since.current = { key, ms: performance.now() };
  /** The detector holds its last value when it cannot decide: one from before this string is not one of it. */
  const f0 = fresh && reading.timestamp >= since.current.ms ? reading.f0 : null;

  const last = useRef({ key, reading });
  if (f0 !== null || last.current.key !== key) last.current = { key, reading: f0 !== null ? reading : { ...reading, f0: null } };
  /** The reading for the digits: the last one with a pitch is kept between notes. */
  const shown = f0 !== null ? reading : last.current.reading;

  // f0 error from the target. Not gated by confidence here: the guidance decides what low confidence means.
  const rawCents = f0 !== null && targetHz !== null ? centsBetween(f0, targetHz) : null;
  // Median + EMA smoothing lives in useSmoothedCents; reset on note, string and mic change.
  const f0Cents = useSmoothedCents(active ? rawCents : null, `${key}:${active}`);

  // The engine's own measurement (f0 of the fitted partial series), run on the last 2 s of input. Stopping it while
  // the string is not fresh empties its buffer.
  const enginePitch = useEnginePitch(isPlaying ? playbackEngine : engine, midi, active && fresh, key, pianoB);
  const partialCents = centsFromTarget(enginePitch, targetHz);
  const storedPartials = analysis?.partials_hz ?? null;

  // The one decision about what to tell the user. Every number, label and meter reads from it.
  const guidance = useGuidance(
    midi !== null && targetHz !== null
      ? {
          micOn: active,
          calibrating: active && reading.isCalibrating,
          selectedMidi: midi,
          targetHz,
          a4,
          f0Hz: f0,
          readingMs: reading.timestamp,
          confidence: reading.confidence,
          confidenceThreshold,
          f0Cents,
          partialCents,
          ownShare: enginePitch?.ownShare ?? null,
          octaveHeard: enginePitch?.octaveHeard ?? null,
          partialsExpected: storedPartials !== null && storedPartials.length >= 2,
        }
      : null,
    key,
  );

  return {
    reading: { ...reading, f0 },
    shown,
    /** A pitch is being heard now. */
    hearing: active && f0 !== null,
    active,
    isPlaying,
    guidance,
    enginePitch,
    partialCents,
    /** What the fit says about its own number (margin as for a recording); null without a fit. */
    fit: enginePitch ? { estimated: enginePitch.f0Estimated, marginCents: marginCents(enginePitch) } : null,
    /** The engine-fit readouts follow the same rule as the big number: nothing while calibrating, silent or too weak. */
    measuredShown: hasValidReading(guidance),
  };
}

export type LiveTuning = ReturnType<typeof useLiveTuning>;
