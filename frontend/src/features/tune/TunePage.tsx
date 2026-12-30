import React, { useEffect, useRef } from 'react';
import { useAudioEngine } from '../../audio/useAudioEngine';
import TuningPanel from './TuningPanel';

/** The Tune step: owns the microphone while it is on screen, and releases it when you leave. */
const TunePage: React.FC = () => {
  const { isRunning, isStarting, engine, start, stop, error } = useAudioEngine();
  const startRef = useRef(start);
  const stopRef = useRef(stop);
  useEffect(() => { startRef.current = start; stopRef.current = stop; });

  // Start on arrival, stop on leaving. The engine hook also disposes on unmount.
  useEffect(() => {
    void startRef.current();
    return () => stopRef.current();
  }, []);

  return <TuningPanel engine={engine} isRunning={isRunning} isStarting={isStarting} start={start} stop={stop} error={error} />;
};

export default TunePage;
