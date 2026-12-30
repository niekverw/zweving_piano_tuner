import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { installFakeAudio, stubSuspendedContext, type FakeAudio } from '../test/fakeAudio';
import { useInputStore } from '../stores/input';
import { AudioEngine } from './audioEngine';

let audio: FakeAudio;
beforeEach(() => { audio = installFakeAudio(); });
afterEach(() => { audio.restore(); vi.useRealTimers(); });

describe('AudioEngine and the microphone state in the header', () => {
  it('stays on when an overtaken engine is thrown away, whichever of the two was made first', async () => {
    for (const thrownAway of [0, 1]) {
      const engines = [await AudioEngine.create(), await AudioEngine.create()];
      engines[thrownAway].dispose();
      expect(useInputStore.getState().active).not.toBeNull();
      expect(useInputStore.getState().active).toBe(engines[1 - thrownAway].input);
      engines[1 - thrownAway].dispose();
      expect(useInputStore.getState().active).toBeNull();
    }
  });
});

describe('AudioEngine.create when the browser does not start the audio', () => {
  it.each(['settles', 'hangs'] as const)('gives up and releases the microphone (resume %s)', async (resume) => {
    vi.useFakeTimers();
    stubSuspendedContext(resume);
    let outcome: unknown = 'still pending';
    void AudioEngine.create().then((e) => { outcome = e; }, (e) => { outcome = e; });
    await vi.advanceTimersByTimeAsync(2000);
    expect(outcome).toMatchObject({ kind: 'suspended' });
    expect(audio.streams[0].tracks[0].stop).toHaveBeenCalled();
    expect(audio.contexts[0].close).toHaveBeenCalled();
    expect(useInputStore.getState().active).toBeNull();
  });
});
