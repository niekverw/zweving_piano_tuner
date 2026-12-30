import { useEffect, useRef, useState } from 'react';
import { AudioEngine } from './audioEngine';
import { PitchDetector, PitchReading } from './pitchDetector';

const NO_READING: PitchReading = { f0: null, confidence: 0, timestamp: 0, isCalibrating: false };
/** An engine that has just started: its detector has said nothing yet, and will calibrate first. */
const STARTING: PitchReading = { ...NO_READING, isCalibrating: true };

export function usePitchDetector(engine: AudioEngine | null, targetHz: number | null): PitchReading {
  const [state, setState] = useState<{ engine: AudioEngine | null; reading: PitchReading }>({ engine: null, reading: NO_READING });
  const detectorRef = useRef<PitchDetector | null>(null);

  useEffect(() => {
    if (!engine) return;
    const detector = new PitchDetector(engine);
    detectorRef.current = detector;
    detector.start((reading) => setState({ engine, reading }));
    return () => {
      detector.stop();
      detectorRef.current = null;
    };
  }, [engine]);

  // After the detector exists; a new target does not restart it.
  useEffect(() => {
    detectorRef.current?.setTargetHz(targetHz);
  }, [engine, targetHz]);

  if (!engine) return NO_READING;
  return state.engine === engine ? state.reading : STARTING;
}
