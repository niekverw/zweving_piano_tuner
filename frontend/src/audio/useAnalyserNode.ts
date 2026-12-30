import { useState, useEffect } from 'react';
import type { AudioEngine } from './audioEngine';

export function useAnalyserNode(
  engine: AudioEngine | null,
  fftSize: number,
  smoothingTimeConstant = 0.8,
): AnalyserNode | null {
  const [node, setNode] = useState<AnalyserNode | null>(null);

  useEffect(() => {
    if (!engine) {
      setNode(null);
      return;
    }

    const analyser = engine.ctx.createAnalyser();
    analyser.fftSize = fftSize;
    analyser.smoothingTimeConstant = smoothingTimeConstant;
    engine.addNode(analyser);
    setNode(analyser);

    return () => {
      try { engine.removeNode(analyser); } catch { /* already removed or disconnected */ }
      try { analyser.disconnect(); } catch { /* already removed or disconnected */ }
      setNode(null);
    };
  }, [engine, fftSize, smoothingTimeConstant]);

  return node;
}
