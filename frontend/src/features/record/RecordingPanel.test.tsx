import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { render, screen, act, fireEvent, cleanup } from '@testing-library/react';
import { MemoryRouter } from 'react-router';
import { installFakeAudio, type FakeAudio } from '../../test/fakeAudio';
import type { AnalysisResult, Session } from '../../types';

const onset = vi.hoisted(() => ({
  cb: null as null | (() => void),
  startListening: vi.fn(),
  stopListening: vi.fn(),
}));

vi.mock('./useOnsetDetector', () => ({
  useOnsetDetector: (cb: () => void) => {
    onset.cb = cb;
    return {
      startListening: onset.startListening,
      stopListening: onset.stopListening,
    };
  },
}));

vi.mock('../../api/client', async (importOriginal) => ({
  ...(await importOriginal<typeof import('../../api/client')>()),
  uploadRecording: vi.fn(),
  getAnalysisStatus: vi.fn(async () => ({})),
  getAnalysisResults: vi.fn(async () => []),
  getRecordings: vi.fn(async () => []),
  getTuningRuns: vi.fn(async () => []),
  resetSessionRecordings: vi.fn(async () => undefined),
}));

import * as api from '../../api/client';
import { useSessionStore } from '../../stores/session';
import { useSettings } from '../../stores/settings';
import RecordingPanel from './RecordingPanel';
import { session } from '../../test/factories';

const upload = vi.mocked(api.uploadRecording);

const measured = {
  f0_hz: 261.2, cents_deviation: -2.7, f0_margin_cents: 0.5, f0_estimated: false, B: 7.87e-4, algorithm_B: 'partial_fit+joint_nmf',
  algorithm_f0: 'partial_series_fit', decay_tau_s: 1.15, error_message: null, f0_et_hz: 261.63, stretch_factor: 0.998, fft_peak_hz: null,
  pyin_voiced_ratio: null, f0_hz_joint: null, B_joint: null, snr_db: null, noise_floor_db: null, spectral_centroid_hz: null, onset_s: null,
  duration_s: null, out_of_date: false,
} as AnalysisResult;

const piano = (id: number, key_max = 72): Session => session({ id, key_min: 48, key_max });

let audio: FakeAudio;

const renderPanel = () => render(<MemoryRouter><RecordingPanel /></MemoryRouter>);

async function flush() {
  await act(async () => { await vi.advanceTimersByTimeAsync(0); });
}
async function advance(ms: number) {
  await act(async () => { await vi.advanceTimersByTimeAsync(ms); });
}
function select(midi: number) {
  act(() => useSessionStore.getState().setSelectedMidi(midi));
}
async function startMic() {
  fireEvent.click(screen.getByRole('button', { name: /start mic/i }));
  await flush();
}
/** Simulate: the player hits the key, then 3 buffers of audio arrive. */
async function playNote() {
  act(() => onset.cb?.());
  await flush();
  act(() => audio.feed(3));
}

beforeEach(() => {
  useSettings.getState().set('autoAdvance', true);
  vi.useFakeTimers();
  audio = installFakeAudio();
  upload.mockReset();
  upload.mockResolvedValue({ id: 1 } as never);
  // The server knows what was saved.
  vi.mocked(api.getAnalysisStatus).mockImplementation(async () => ({ ...useSessionStore.getState().keyStatuses }) as Record<string, string>);
  onset.startListening.mockClear();
  onset.stopListening.mockClear();
  useSessionStore.setState({
    currentSession: piano(1), selectedMidi: 60, keyStatuses: {}, analysisResults: {},
    duplicateNotes: [], error: null, analysisResultsLoaded: false, tuningRunsLoaded: false, sessions: [], recordAllKeys: [],
  });
});

afterEach(() => {
  audio.restore();
  vi.useRealTimers();
});

describe('wrong-note recordings', () => {
  it('(a) switching key mid-recording never uploads the take under the new note', async () => {
    renderPanel();
    await startMic();
    await playNote();
    select(61);
    await advance(5000);
    expect(upload.mock.calls.filter((c) => c[1] === 61)).toEqual([]);
    expect(upload).not.toHaveBeenCalled(); // the abandoned take is discarded
  });

  it('(b) Cancel mid-recording produces nothing that uploads when the next key is selected', async () => {
    renderPanel();
    await startMic();
    await playNote();
    fireEvent.click(screen.getByRole('button', { name: /^cancel$/i }));
    await flush();
    select(62);
    await advance(5000);
    expect(upload).not.toHaveBeenCalled();
  });

  it('(c1) switching piano mid-take never uploads to the new piano', async () => {
    renderPanel();
    await startMic();
    await playNote();
    act(() => useSessionStore.setState({ currentSession: piano(2) }));
    await advance(5000);
    expect(upload.mock.calls.filter((c) => c[0] === 2)).toEqual([]);
    expect(upload).not.toHaveBeenCalled();
  });

  it('(c2) leaving the Recording tab mid-take discards it and releases the microphone', async () => {
    const { unmount } = renderPanel();
    await startMic();
    await playNote();
    unmount();
    await advance(5000);
    expect(upload).not.toHaveBeenCalled();
    for (const s of audio.streams) for (const t of s.tracks) expect(t.stop).toHaveBeenCalled();
  });

  it('(d) a take cut off by a call is never uploaded: with an event or without, back in time or not; a good one is', async () => {
    const { unmount } = renderPanel();
    await startMic();
    const [track] = audio.streams[0].tracks;
    // A short interruption leaves a hole, although the microphone hears again at the end.
    await playNote();
    act(() => { track.muted = true; track.dispatchEvent(new Event('mute')); track.muted = false; });
    await advance(5000);
    expect(upload).not.toHaveBeenCalled();
    expect(screen.getByText(/interrupted/i)).toBeInTheDocument();
    // The phone slept: everything runs again, but the audio stood still.
    await playNote();
    audio.contexts[0].stoodStill = 1;
    await advance(5000);
    expect(upload).not.toHaveBeenCalled();
    // Only saying that the audio runs is no interruption.
    useSettings.getState().set('autoAdvance', false);
    await playNote();
    act(() => { audio.contexts[0].dispatchEvent(new Event('statechange')); });
    await advance(5000);
    expect(upload).toHaveBeenCalledTimes(1);
    upload.mockClear();
    // Taken away without an event, near the end, and with the page out of sight.
    vi.spyOn(document, 'visibilityState', 'get').mockReturnValue('hidden');
    await playNote();
    await advance(3000);
    track.muted = true;
    await advance(5000);
    expect(upload).not.toHaveBeenCalled();
    unmount();
    vi.restoreAllMocks();
  });
});

describe('state machine in the UI', () => {
  it('uploads under the note and piano it was recorded for, then is ready again (auto-advance off)', async () => {
    renderPanel();
    act(() => useSettings.getState().set('autoAdvance', false)); // a preference from the settings drawer
    await startMic();
    await playNote();
    await advance(4100);
    expect(upload).toHaveBeenCalledTimes(1);
    expect(upload.mock.calls[0][0]).toBe(1);
    expect(upload.mock.calls[0][1]).toBe(60);
    await flush();
    expect(screen.queryByText(/uploading/i)).toBeNull();
    expect(screen.getByText(/saved/i)).toBeInTheDocument();
    expect(useSessionStore.getState().selectedMidi).toBe(60);

    // ready to record the same key again
    await playNote();
    await advance(4100);
    expect(upload).toHaveBeenCalledTimes(2);
    expect(upload.mock.calls[1][1]).toBe(60);
  });

  it('auto-advances to the next key, and stays ready on the last one left', async () => {
    useSessionStore.setState({ currentSession: piano(1, 61), selectedMidi: 60, keyStatuses: Object.fromEntries(Array.from({ length: 12 }, (_, i) => [48 + i, 'done' as const])) });
    renderPanel();
    await startMic();
    await playNote();
    await advance(4100);
    await flush();
    expect(useSessionStore.getState().selectedMidi).toBe(61);
    await playNote();
    await advance(4100);
    await flush();
    expect(upload).toHaveBeenCalledTimes(2);
    expect(upload.mock.calls[1][1]).toBe(61);
    expect(useSessionStore.getState().selectedMidi).toBe(61);
    await playNote();
    await advance(4100);
    expect(upload).toHaveBeenCalledTimes(3);
  });

  it('knows a key that already had a recording from a new one, although both have one once saved', async () => {
    useSessionStore.setState({ selectedMidi: 60, keyStatuses: { 60: 'done', 61: 'done', 63: 'done' } });
    renderPanel();
    await startMic();
    const record = async () => { await playNote(); await advance(4100); await flush(); };
    await record();
    expect(useSessionStore.getState().selectedMidi).toBe(61);
    await record();
    expect(useSessionStore.getState().selectedMidi).toBe(62);
    await record();
    expect(useSessionStore.getState().selectedMidi).toBe(64);
  });

  it.each([true, false])('after the last marked key goes on to the lowest key without a recording, once that key is measured (auto-advance %s)', async (autoAdvance) => {
    useSettings.getState().set('autoAdvance', autoAdvance);
    const marked = [24, 29, 36, 41, 48, 53, 60, 65, 72, 77, 84];
    const done = (keys: number[]) => ({
      keyStatuses: Object.fromEntries(keys.map((m) => [m, 'done' as const])), analysisResults: Object.fromEntries(keys.map((m) => [m, measured])),
    });
    useSessionStore.setState({ currentSession: session({ id: 1, key_min: 21, key_max: 108 }), selectedMidi: 89, ...done(marked), analysisResultsLoaded: true, tuningRunsLoaded: true });
    vi.mocked(api.getAnalysisStatus).mockResolvedValue({ 89: 'analyzing' });
    renderPanel();
    await startMic();
    await playNote();
    await advance(4100);
    await flush();
    expect(useSessionStore.getState().selectedMidi).toBe(89);
    expect(screen.queryByRole('button', { name: 'Go to Tune' })).toBeNull();
    act(() => useSessionStore.setState(done([...marked, 89])));
    expect(useSessionStore.getState().selectedMidi).toBe(autoAdvance ? 21 : 89);
    expect(screen.getByText('You can tune now. More keys help, especially where copper strings change to steel.')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Go to Tune' })).toBeEnabled();
    expect(screen.getByRole('button', { name: `Next to record: ${autoAdvance ? 'A#0' : 'A0'}` })).toBeInTheDocument();
  });

  it('records all keys for who chooses that, also with nothing recorded, and goes back to the marked ones', () => {
    useSessionStore.setState({ currentSession: session({ id: 1, key_min: 21, key_max: 108 }), noteIsDefault: true, analysisResultsLoaded: true, tuningRunsLoaded: true });
    const { unmount } = renderPanel();
    expect(useSessionStore.getState().selectedMidi).toBe(24);
    fireEvent.click(screen.getByRole('button', { name: 'Record all keys' }));
    expect(useSessionStore.getState().selectedMidi).toBe(21);
    fireEvent.click(screen.getByRole('button', { name: 'Next to record: A#0' }));
    unmount();
    renderPanel();
    fireEvent.click(screen.getByRole('button', { name: 'Next to record: B0' }));
    fireEvent.click(screen.getByRole('button', { name: 'Record only 12 keys' }));
    expect(useSessionStore.getState().selectedMidi).toBe(24);
    expect(screen.getByText(/marked keys recorded/)).toHaveTextContent('0 of 12 marked keys recorded');
  });

  it('does not auto-advance when the user picked another key during the upload', async () => {
    let resolveUpload: (v: never) => void = () => {};
    upload.mockImplementation(() => new Promise((r) => { resolveUpload = r as never; }));
    renderPanel();
    await startMic();
    await playNote();
    await advance(4100);
    select(70);
    await act(async () => { resolveUpload({ id: 1 } as never); });
    await flush();
    expect(useSessionStore.getState().selectedMidi).toBe(70);
  });

  it('keeps the take on upload failure and offers Try again and Discard', async () => {
    upload.mockRejectedValueOnce(new Error('Server said no'));
    renderPanel();
    act(() => useSettings.getState().set('autoAdvance', false)); // a preference from the settings drawer
    await startMic();
    await playNote();
    await advance(4100);
    await flush();
    expect(screen.getByText(/server said no/i)).toBeInTheDocument();
    expect(screen.getByRole('button', { name: /discard/i })).toBeInTheDocument();
    act(() => useSessionStore.getState().setSelectedMidi(62)); // looking at another note meanwhile
    fireEvent.click(screen.getByRole('button', { name: 'Try again' }));
    await flush();
    expect(upload).toHaveBeenCalledTimes(2);
    expect(upload.mock.calls[1][1]).toBe(60);
    expect(upload.mock.calls[1][2]).toBe(upload.mock.calls[0][2]); // the same blob
    expect(screen.queryByText(/server said no/i)).not.toBeInTheDocument();
  });

  it('stops a microphone stream that resolves after the user stopped the mic', async () => {
    let resolveMic: (s: unknown) => void = () => {};
    audio.getUserMedia.mockImplementationOnce(() => new Promise((r) => { resolveMic = r; }));
    renderPanel();
    await startMic();
    fireEvent.click(screen.getByRole('button', { name: /stop mic/i }));
    const late = audio.newStream();
    await act(async () => { resolveMic(late); });
    await flush();
    expect(late.tracks[0].stop).toHaveBeenCalled();
    expect(onset.startListening).not.toHaveBeenCalled();
  });
});

describe('the take field', () => {
  const field = () => screen.getByRole('region', { name: 'Recording' });

  it('says what to play, then records, and shows the verdict only once the new measurement is in', async () => {
    useSettings.getState().set('autoAdvance', false);
    useSessionStore.setState({ keyStatuses: { 60: 'done' }, analysisResults: { 60: measured } });
    upload.mockImplementation(async () => ({ updated_at: 'v2' }) as never);
    vi.mocked(api.getAnalysisStatus).mockResolvedValue({ '60': 'analyzing' });
    renderPanel();
    await startMic();
    expect(field()).toHaveTextContent('Play C4');
    await playNote();
    expect(field()).toHaveTextContent('Recording');
    await advance(4100);
    await flush();
    // The old result belongs to the take that was replaced: it is gone, and nothing is claimed yet.
    expect(field()).toHaveTextContent('Analyzing');
    expect(useSessionStore.getState().analysisResults[60]).toBeUndefined();
    act(() => useSessionStore.setState({ keyStatuses: { 60: 'suspect' }, analysisResults: { 60: measured } }));
    expect(field()).toHaveTextContent('Doubtful');
    expect(field()).toHaveAttribute('data-state', 'wait');
  });

  it('after moving on by itself, still shows the verdict of the note just recorded, and a doubtful one until it is redone', async () => {
    upload.mockImplementation(async () => ({ updated_at: 'v2' }) as never);
    vi.mocked(api.getAnalysisStatus).mockResolvedValue({ '60': 'analyzing' });
    renderPanel();
    await startMic();
    await playNote();
    await advance(4100);
    await flush();
    const last = screen.getByRole('region', { name: 'Last result' });
    expect(useSessionStore.getState().selectedMidi).toBe(61);
    expect(last).toHaveTextContent('Just recorded:C4 — Analyzing…');
    act(() => useSessionStore.setState({ keyStatuses: { 60: 'suspect' } }));
    expect(last).toHaveTextContent('C4 — Recording doubtful');
    await advance(600);
    await playNote();
    expect(last).not.toHaveTextContent('Just recorded');
    expect(last).toHaveTextContent('Recorded earlier:!C4 — Recording doubtful');
    fireEvent.click(screen.getByRole('button', { name: 'Go back to C4' }));
    expect(useSessionStore.getState().selectedMidi).toBe(60);
  });

  it('jumps to the next key to redo, and says nothing before the recordings are known', () => {
    useSessionStore.setState({ keyStatuses: { 60: 'done', 64: 'suspect' }, analysisResultsLoaded: false });
    renderPanel();
    expect(screen.queryByRole('button', { name: /next key/i })).toBeNull();
    act(() => useSessionStore.setState({ analysisResultsLoaded: true }));
    fireEvent.click(screen.getByRole('button', { name: 'Next to record again: E4' }));
    expect(useSessionStore.getState().selectedMidi).toBe(64);
  });

  it('leads to Analyze once every key has a recording, also with a red one left', () => {
    const all = Object.fromEntries(Array.from({ length: 88 }, (_, i) => [21 + i, 'done' as const]));
    const rest: Record<number, 'done' | 'suspect'> = { ...all, 60: 'suspect' };
    delete rest[72];
    useSessionStore.setState({ keyStatuses: rest, analysisResults: { 60: measured }, analysisResultsLoaded: true });
    renderPanel();
    expect(screen.queryByRole('link', { name: 'Go to Analyze' })).toBeNull();
    act(() => useSessionStore.setState({ keyStatuses: { ...all, 60: 'suspect' } }));
    expect(screen.getByRole('link', { name: 'Go to Analyze' })).toHaveAttribute('href', '/pianos/1/analysis?note=60');
  });

  it('names the note and the piano when a take is lost after the page was left', async () => {
    let fail: (e: Error) => void = () => {};
    upload.mockImplementation(() => new Promise((_, reject) => { fail = reject; }));
    const { unmount } = renderPanel();
    await startMic();
    await playNote();
    await advance(4100);
    unmount();
    await act(async () => { fail(new Error('Server said no')); });
    expect(useSessionStore.getState().error).toBe('Recording of C4 on “Piano 1” wasn’t saved: Server said no');
  });
});

describe('last result', () => {
  const show = (result: Partial<AnalysisResult>, status: 'done' | 'suspect' = 'done') => {
    useSessionStore.setState({ keyStatuses: { 60: status }, analysisResults: { 60: { ...measured, ...result } }, analysisResultsLoaded: true });
    renderPanel();
    return screen.getByRole('region', { name: 'Last result' });
  };

  it('shows the margin from 1 cent, and calls only an estimated pitch estimated', () => {
    expect(show({ f0_margin_cents: 0.6, f0_estimated: false })).not.toHaveTextContent(/±\s*\d|Estimated/);
  });
  it('shows an estimate with its margin, and does not call a measured B assumed', () => {
    const result = show({ f0_margin_cents: 3.8, f0_estimated: true, algorithm_f0: 'partial_series_fit+assumed_B' });
    expect(result).toHaveTextContent('≈ −2.7 ± 4');
    expect(result).toHaveTextContent('Estimated');
    expect(result).not.toHaveTextContent('typical value used');
  });
  it('says an unknown margin is unknown, but nothing about a row from before margins', () => {
    expect(show({ f0_margin_cents: null, f0_estimated: false })).toHaveTextContent('± unknown');
    cleanup();
    expect(show({ f0_margin_cents: null, f0_estimated: null })).not.toHaveTextContent('±');
  });
  it('gives the reason of a doubtful note, and never a zero for what was not measured', () => {
    const result = show({ f0_hz: null, cents_deviation: null, B: null, decay_tau_s: null, error_message: 'no stable pitch', algorithm_f0: 'partial_series_fit+assumed_B' }, 'suspect');
    expect(result).toHaveTextContent('Not measured');
    expect(result).toHaveTextContent('no stable pitch');
    expect(result).toHaveTextContent('typical value used');
    expect(result).not.toHaveTextContent('0.0');
  });
  it('keeps a remark apart from the verdict', () => {
    const result = show({ unison_split_cents: 6.4 });
    expect(result).toHaveTextContent('C4 — Recording OK');
    expect(result).toHaveTextContent('RemarkTwo strings of this note are about 6 cents apart');
  });
  it('says it is loading until the results have arrived, then what there is', () => {
    renderPanel();
    expect(screen.getByText('Loading the result…')).toBeInTheDocument();
    act(() => useSessionStore.setState({ analysisResultsLoaded: true }));
    expect(screen.getByText('C4 hasn’t been recorded yet.')).toBeInTheDocument();
  });
});

describe('microphone errors', () => {
  it('shows a plain message when the microphone is blocked', async () => {
    audio.getUserMedia.mockRejectedValueOnce(new DOMException('x', 'NotAllowedError'));
    renderPanel();
    await startMic();
    expect(screen.getByRole('alert')).toHaveTextContent(/blocked/i);
  });
});
