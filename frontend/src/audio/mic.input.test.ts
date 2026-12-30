import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { installFakeAudio, type FakeAudio } from '../test/fakeAudio';
import { micConstraints, processingWarning, openInput, routeChannel, requestMicStream } from './mic';
import { useInputStore, missingMessage } from '../stores/input';

let audio: FakeAudio;
beforeEach(() => { audio = installFakeAudio(); localStorage.clear(); });
afterEach(() => audio.restore());

describe('browser audio processing', () => {
  it('asks for echo cancellation, noise suppression and automatic gain control to be off', () => {
    const c = micConstraints(44100);
    expect(c).toMatchObject({ echoCancellation: false, noiseSuppression: false, autoGainControl: false });
  });

  it('opens the input with all three off', async () => {
    await openInput(44100);
    expect(audio.getUserMedia.mock.calls[0][0].audio).toMatchObject({ echoCancellation: false, noiseSuppression: false, autoGainControl: false });
  });

  it('warns, naming each one, when the browser still reports processing on', async () => {
    audio.getUserMedia.mockImplementationOnce(async () => {
      const s = audio.newStream();
      s.tracks[0].settings = { ...s.tracks[0].settings, autoGainControl: true, noiseSuppression: true };
      return s;
    });
    const { info } = await openInput(44100);
    expect(info.processingOn).toEqual(['noise suppression', 'automatic gain control']);
    expect(processingWarning(info)).toMatch(/noise suppression, automatic gain control/);
  });

  it('gives no warning when everything is off', async () => {
    const { info } = await openInput(44100);
    expect(processingWarning(info)).toBeNull();
  });
});

describe('choosing an input', () => {
  it('asks for the exact device', () => {
    expect(micConstraints(44100, { deviceId: 'usb-1', channel: 'mix' }).deviceId).toEqual({ exact: 'usb-1' });
    expect(micConstraints(44100).deviceId).toBeUndefined();
  });

  it('requests two channels so a signal only on input 2 is not lost', () => {
    expect(micConstraints(44100).channelCount).toEqual({ ideal: 2 });
  });

  it('a missing chosen device is an error that says so, never a silent switch to another input', async () => {
    audio.getUserMedia.mockRejectedValueOnce(Object.assign(new Error('x'), { name: 'OverconstrainedError' }));
    await expect(requestMicStream({ deviceId: { exact: 'gone' } })).rejects.toMatchObject({ kind: 'input-missing' });
    expect(audio.getUserMedia).toHaveBeenCalledTimes(1); // no second attempt with another device
  });

  it('listens to one channel of a two-channel input, or the whole stream', () => {
    const ctx = new AudioContext();
    const stream = audio.newStream() as unknown as MediaStream;
    const split = vi.spyOn(ctx, 'createChannelSplitter');
    routeChannel(ctx, stream, 'mix', 2);
    routeChannel(ctx, stream, '2', 1); // mono device: nothing to pick
    expect(split).not.toHaveBeenCalled();
    routeChannel(ctx, stream, '2', 2);
    expect(split).toHaveBeenCalledWith(2);
  });
});

describe('remembered input', () => {
  it('is saved in localStorage and read back', () => {
    useInputStore.getState().select({ deviceId: 'usb-1', channel: '2' });
    expect(JSON.parse(localStorage.getItem('pianotuner.input')!)).toMatchObject({ deviceId: 'usb-1', channel: '2' });
  });

  it('tells the user when the remembered device is not connected', () => {
    const sel = { deviceId: 'usb-1', channel: 'mix' as const };
    const msg = missingMessage(sel, [{ deviceId: 'a', label: 'Built-in' }], 'Scarlett 2i2');
    expect(msg).toMatch(/Scarlett 2i2/);
    expect(msg).toMatch(/isn’t connected/);
    expect(msg).toMatch(/choose another input/);
    expect(missingMessage(sel, [{ deviceId: 'usb-1', label: 'Scarlett 2i2' }], 'Scarlett 2i2')).toBeNull();
  });

  it('cannot judge while labels are hidden (before permission)', () => {
    expect(missingMessage({ deviceId: 'usb-1', channel: 'mix' }, [{ deviceId: 'a', label: '' }], null)).toBeNull();
  });

  it('reports an unplugged active input and keeps the choice', async () => {
    useInputStore.setState({ selection: { deviceId: 'usb-1', channel: 'mix' }, savedLabel: 'Scarlett', active: { label: 'Scarlett', deviceId: 'usb-1', channels: 2, chosen: { deviceId: 'usb-1', channel: 'mix' }, processingOn: [] } });
    (navigator.mediaDevices.enumerateDevices as ReturnType<typeof vi.fn>).mockResolvedValueOnce([
      { kind: 'audioinput', deviceId: 'a', label: 'Built-in' },
    ]);
    await useInputStore.getState().refreshDevices();
    const s = useInputStore.getState();
    expect(s.notice).toMatch(/isn’t connected/);
    expect(s.selection.deviceId).toBe('usb-1');
  });
});
