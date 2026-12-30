import { measureLive, type LiveFit } from './liveFit';

export interface PitchRequest { id: number; samples: Float32Array; sampleRate: number; f0Et: number; keyB: number | null }
export interface PitchResponse { id: number; fit: LiveFit }

export interface PitchRunner {
  /** Measure one note; resolves with the fit. `keyB`: see measurePitch. */
  measure(samples: Float32Array, sampleRate: number, f0Et: number, keyB: number | null): Promise<LiveFit>;
  dispose(): void;
}

/**
 * A runner that measures in a Web Worker so the 30 fps drawing is never blocked. Where there are no workers
 * (tests) it measures on the main thread, one task later.
 */
export function createPitchRunner(): PitchRunner {
  if (typeof Worker === 'undefined') {
    return {
      measure: (samples, sampleRate, f0Et, keyB) => new Promise((resolve) => { setTimeout(() => resolve(measureLive(samples, sampleRate, f0Et, keyB)), 0); }),
      dispose: () => {},
    };
  }
  const worker = new Worker(new URL('./enginePitch.worker.ts', import.meta.url), { type: 'module' });
  const pending = new Map<number, (fit: LiveFit) => void>();
  let nextId = 1;
  worker.onmessage = (e: MessageEvent<PitchResponse>) => {
    pending.get(e.data.id)?.(e.data.fit);
    pending.delete(e.data.id);
  };
  return {
    measure: (samples, sampleRate, f0Et, keyB) => new Promise((resolve) => {
      const id = nextId++;
      pending.set(id, resolve);
      const req: PitchRequest = { id, samples, sampleRate, f0Et, keyB };
      worker.postMessage(req, [samples.buffer]);
    }),
    dispose: () => { worker.terminate(); pending.clear(); },
  };
}
