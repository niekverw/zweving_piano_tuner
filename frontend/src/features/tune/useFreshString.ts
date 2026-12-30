import { useEffect, useRef, useState } from 'react';
import type { AudioEngine } from '../../audio/audioEngine';
import { useAnalyserNode } from '../../audio/useAnalyserNode';
import { dbToLinear } from '../../audio/pitchDetection';
import { createOnsetTrigger } from '../../shared/onsetTrigger';
import { midiToEtFreq } from '../../utils/midi';
import type { Step } from '../../shared/strings';

const FFT_SIZE = 4096;       // as the Record page, on whose recordings the onset rule was tuned
const FRAME_MS = 33;
const SILENCE_RMS = 1e-4;

/**
 * False from a change to another string of the same note until that string can be heard: until the key is struck
 * (also over the ringing of the last one) or the sound has stopped. Without this the string before would still be
 * sounding the same note, and its reading would show for the new one.
 */
export function useFreshString(engine: AudioEngine | null, step: Step | null): boolean {
  const key = step ? `${step.midi}:${step.string}` : '';
  const last = useRef<{ key: string; midi: number | null }>({ key, midi: step?.midi ?? null });
  const waiting = useRef<string | null>(null);
  if (last.current.key !== key) {
    waiting.current = step !== null && last.current.midi === step.midi ? key : null;
    last.current = { key, midi: step?.midi ?? null };
  }
  const [, setOpened] = useState('');
  const analyser = useAnalyserNode(engine, FFT_SIZE);
  const gated = waiting.current === key;
  const midi = step?.midi ?? null;

  useEffect(() => {
    if (!gated || !analyser || midi === null) return;
    const trigger = createOnsetTrigger(analyser.context.sampleRate / FFT_SIZE, midiToEtFreq(midi));
    const samples = new Float32Array(analyser.fftSize);
    const spectrum = new Float32Array(analyser.frequencyBinCount);
    const timer = setInterval(() => {
      analyser.getFloatTimeDomainData(samples);
      let sum = 0;
      for (const v of samples) sum += v * v;
      analyser.getFloatFrequencyData(spectrum);
      if (Math.sqrt(sum / samples.length) < SILENCE_RMS || trigger.push(dbToLinear(spectrum))) {
        waiting.current = null;
        setOpened(key);
      }
    }, FRAME_MS);
    return () => clearInterval(timer);
  }, [gated, analyser, key, midi]);

  // With the microphone off nothing is heard, so there is nothing to keep out.
  return !gated || engine === null;
}
