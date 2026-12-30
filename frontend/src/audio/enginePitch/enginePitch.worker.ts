/** Runs the engine's pitch measurement off the main thread (it takes a few hundred milliseconds). */
import { measureLive } from './liveFit';
import type { PitchRequest, PitchResponse } from './pitchRunner';

const scope = self as unknown as {
  onmessage: ((e: { data: PitchRequest }) => void) | null;
  postMessage: (m: PitchResponse) => void;
};

scope.onmessage = (e) => {
  const { id, samples, sampleRate, f0Et, keyB } = e.data;
  scope.postMessage({ id, fit: measureLive(samples, sampleRate, f0Et, keyB) });
};
