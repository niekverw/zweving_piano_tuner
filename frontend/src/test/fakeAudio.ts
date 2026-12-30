import { vi } from 'vitest';

/**
 * Minimal fakes for getUserMedia / AudioContext / ScriptProcessorNode so that the
 * recording flow can be exercised in jsdom without a real microphone.
 */
export interface FakeTrack extends EventTarget {
  stop: ReturnType<typeof vi.fn>;
  label: string;
  /** What the browser reports it really applied. Tests change this. */
  settings: Record<string, unknown>;
  getSettings(): Record<string, unknown>;
  onended: (() => void) | null;
  readyState: 'live' | 'ended';
  muted: boolean;
}
export interface FakeStream { tracks: FakeTrack[]; getTracks(): FakeTrack[]; getAudioTracks(): FakeTrack[] }
export interface FakeProcessor {
  onaudioprocess: ((e: unknown) => void) | null;
  connect: ReturnType<typeof vi.fn>;
  disconnect: ReturnType<typeof vi.fn>;
}

export interface FakeAudio {
  getUserMedia: ReturnType<typeof vi.fn>;
  streams: FakeStream[];
  contexts: Array<EventTarget & { close: ReturnType<typeof vi.fn>; stoodStill: number }>;
  processors: FakeProcessor[];
  /** Push `chunks` buffers of 4096 samples through every connected processor. */
  feed(chunks?: number, level?: number): void;
  newStream(): FakeStream;
  restore(): void;
}

export function installFakeAudio(): FakeAudio {
  const streams: FakeStream[] = [];
  const contexts: FakeAudio['contexts'] = [];
  const processors: FakeProcessor[] = [];

  const newStream = (): FakeStream => {
    const track: FakeTrack = Object.assign(new EventTarget(), {
      stop: vi.fn(), label: 'Fake microphone', onended: null, readyState: 'live' as const, muted: false,
      settings: { echoCancellation: false, noiseSuppression: false, autoGainControl: false, channelCount: 1, deviceId: 'fake-mic' },
      getSettings(this: FakeTrack) { return this.settings; },
    });
    const stream: FakeStream = { tracks: [track], getTracks: () => [track], getAudioTracks: () => [track] };
    streams.push(stream);
    return stream;
  };

  class FakeAudioContext extends EventTarget {
    state = 'running';
    sampleRate = 44100;
    /** Seconds the clock of the audio stood still. Tests change this. */
    stoodStill = 0;
    get currentTime() { return Date.now() / 1000 - this.stoodStill; }
    destination = {};
    close = vi.fn(() => Promise.resolve());
    resume = vi.fn(() => Promise.resolve());
    constructor() { super(); contexts.push(this); }
    createMediaStreamSource() { return { connect: vi.fn(), disconnect: vi.fn() }; }
    createScriptProcessor() {
      const p: FakeProcessor = { onaudioprocess: null, connect: vi.fn(), disconnect: vi.fn() };
      processors.push(p);
      return p;
    }
    createGain() { return { connect: vi.fn(), disconnect: vi.fn() }; }
    createChannelSplitter() { return { connect: vi.fn(), disconnect: vi.fn() }; }
    createAnalyser() {
      return { connect: vi.fn(), disconnect: vi.fn(), fftSize: 0, frequencyBinCount: 2048, getFloatFrequencyData: vi.fn(), getFloatTimeDomainData: vi.fn() };
    }
  }

  const getUserMedia = vi.fn(async () => newStream());
  const prevMedia = Object.getOwnPropertyDescriptor(navigator, 'mediaDevices');
  Object.defineProperty(navigator, 'mediaDevices', {
    value: { getUserMedia, enumerateDevices: vi.fn(async () => []), addEventListener: vi.fn() }, configurable: true,
  });
  vi.stubGlobal('AudioContext', FakeAudioContext);

  return {
    getUserMedia, streams, contexts, processors, newStream,
    feed(chunks = 3, level = 0.1) {
      for (let i = 0; i < chunks; i++) {
        for (const p of processors) {
          p.onaudioprocess?.({ inputBuffer: { getChannelData: () => new Float32Array(4096).fill(level) } });
        }
      }
    },
    restore() {
      if (prevMedia) Object.defineProperty(navigator, 'mediaDevices', prevMedia);
      else delete (navigator as unknown as Record<string, unknown>).mediaDevices;
      vi.unstubAllGlobals();
    },
  };
}

/**
 * From now on a new AudioContext is created suspended and stays so: resume() settles without starting it, or (Safari
 * without a user gesture) never settles. Call after installFakeAudio(), whose restore() undoes this too.
 */
export function stubSuspendedContext(resume: 'settles' | 'hangs' = 'settles'): void {
  const Base = AudioContext as unknown as new () => object;
  class SuspendedContext extends Base {
    state = 'suspended';
    resume = vi.fn(() => (resume === 'hangs' ? new Promise<void>(() => {}) : Promise.resolve()));
  }
  vi.stubGlobal('AudioContext', SuspendedContext);
}
