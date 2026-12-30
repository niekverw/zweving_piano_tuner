import { describe, it, expect, vi, beforeEach } from 'vitest';

vi.mock('../api/client', async (importOriginal) => ({
  ...(await importOriginal<typeof import('../api/client')>()),
  getTuningRuns: vi.fn(),
  getSession: vi.fn(),
  createSession: vi.fn(),
  deleteSession: vi.fn(),
  analyzeRecording: vi.fn(),
  getAnalysisStatus: vi.fn(),
  getAnalysisResults: vi.fn(),
  getRecordings: vi.fn(),
  resetSessionRecordings: vi.fn(),
  createTuningRun: vi.fn(),
  getTuningProgress: vi.fn(async () => []),
  markString: vi.fn(),
  updateSession: vi.fn(),
  getTuningRun: vi.fn(),
  getSessions: vi.fn(),
  getMe: vi.fn(),
}));

import * as api from '../api/client';
import { chosen, useSessionStore } from './session';
import type { AnalysisResult, Recording, Session, StringTuning, TuningRun } from '../types';
import { session, tuningRun } from '../test/factories';

const runs = vi.mocked(api.getTuningRuns);
const piano = (id: number): Session => session({ id });
const store = () => useSessionStore.getState();

describe('tuningRunsLoaded', () => {
  beforeEach(() => store().setCurrentSession(piano(1)));

  it('is true once the runs arrived, also when there are none, and reset by another piano', async () => {
    expect(store().tuningRunsLoaded).toBe(false);
    runs.mockResolvedValueOnce([]);
    await store().loadTuningRuns();
    expect(store().tuningRunsLoaded).toBe(true);
    store().setCurrentSession(piano(2));
    expect(store().tuningRunsLoaded).toBe(false);
  });

  it('stays false on failure', async () => {
    runs.mockRejectedValueOnce(new Error('down'));
    await store().loadTuningRuns();
    expect(store().tuningRunsLoaded).toBe(false);
  });

  it('is not set by the answer for a piano that is no longer open', async () => {
    runs.mockImplementationOnce(async () => { store().setCurrentSession(piano(2)); return []; });
    await store().loadTuningRuns();
    expect(store().tuningRunsLoaded).toBe(false);
  });
});

describe("leaving a piano clears everything that was its own", () => {
  const stale = () => ({
    keyStatuses: { 60: 'done' as const }, analysisResults: { 60: { out_of_date: true } as AnalysisResult }, analysisResultsLoaded: true,
    tuningRuns: [], tuningRunsLoaded: true, recordingVersions: { 60: 'v1' }, duplicateNotes: [60], remeasuring: { done: 0, total: 1 },
    analysing: Symbol(),
  });
  const empty = {
    keyStatuses: {}, analysisResults: {}, analysisResultsLoaded: false, tuningRuns: [], tuningRunsLoaded: false,
    recordingVersions: {}, duplicateNotes: [], remeasuring: null, analysing: null,
  };
  beforeEach(() => { store().setCurrentSession(piano(1)); useSessionStore.setState(stale()); });

  it('on switching', () => {
    store().setCurrentSession(piano(2));
    expect(store()).toMatchObject(empty);
  });
  it('on creating another', async () => {
    vi.mocked(api.createSession).mockResolvedValueOnce(piano(2));
    await store().createSession({ name: 'x', key_min: 21, key_max: 108, a4_hz: 440, private: false });
    expect(store()).toMatchObject(empty);
  });
  it('on deleting it', async () => {
    vi.mocked(api.deleteSession).mockResolvedValueOnce(undefined as never);
    await store().deleteSession(1);
    expect(store()).toMatchObject(empty);
  });
});

describe('measuring again, when the piano changes under it', () => {
  const outOfDate = () => ({ analysisResults: { 60: { out_of_date: true } as AnalysisResult } });
  /** Answers to the status poll, given one by one by the test. */
  let replies: ((s: Record<string, string>) => void)[];
  beforeEach(() => {
    store().setCurrentSession(piano(1));
    useSessionStore.setState({ ...outOfDate(), remeasuring: null });
    replies = [];
    vi.mocked(api.analyzeRecording).mockReset().mockResolvedValue(undefined as never);
    vi.mocked(api.getAnalysisStatus).mockReset().mockImplementation(() => new Promise((resolve) => { replies.push(resolve as never); }));
  });
  const polled = (n: number) => vi.waitFor(() => expect(replies).toHaveLength(n));

  it('a late reply for the previous piano leaves the next one its own progress', async () => {
    const first = store().remeasureOutOfDate();
    await polled(1);
    store().setCurrentSession(piano(2));
    useSessionStore.setState(outOfDate());
    void store().remeasureOutOfDate();
    await polled(2);
    replies[0]({});
    expect(await first).toBe(false);
    expect(store().remeasuring).toEqual({ done: 0, total: 1 });
    store().setCurrentSession(piano(3));
  });

  it('is given up for good, also after coming back to the same piano', async () => {
    const first = store().remeasureOutOfDate();
    await polled(1);
    store().setCurrentSession(piano(2));
    store().setCurrentSession(piano(1));
    replies[0]({});
    expect(await first).toBe(false);
    expect(store().remeasuring).toBeNull();
  });
});

describe('retrying a method that could not start', () => {
  it('asks again for the piano it was started for, not the one open now', async () => {
    store().setCurrentSession(piano(1));
    vi.mocked(api.createTuningRun).mockReset().mockRejectedValue(new Error('down'));
    await store().startTuningRun('entropy');
    const retry = store().failure?.retry;
    store().setCurrentSession(piano(2));
    retry?.();
    await vi.waitFor(() => expect(vi.mocked(api.createTuningRun).mock.calls).toEqual([[1, 'entropy'], [1, 'entropy']]));
  });
});

describe('clearing the recordings', () => {
  const recorded = () => ({ keyStatuses: { 60: 'done' as const }, analysisResults: { 60: {} as AnalysisResult }, analysisResultsLoaded: true, selectedMidi: 60 });
  beforeEach(() => { store().setCurrentSession(piano(1)); useSessionStore.setState(recorded()); });

  it('leaves the screen data of a piano opened in the meantime alone', async () => {
    vi.mocked(api.resetSessionRecordings).mockImplementationOnce(async () => {
      store().setCurrentSession(piano(2));
      useSessionStore.setState(recorded());
    });
    expect(await store().resetRecordings(1)).toBe(true);
    expect(store()).toMatchObject(recorded());
  });

  it('knows afterwards that there are no results, without loading them', async () => {
    vi.mocked(api.resetSessionRecordings).mockResolvedValueOnce(undefined);
    await store().resetRecordings(1);
    expect(store()).toMatchObject({ keyStatuses: {}, analysisResults: {}, analysisResultsLoaded: true, tuningRunsLoaded: true, selectedMidi: 60 });
  });
});

/** A promise the test settles when it likes: a reply that is late. */
function deferred<T>() {
  let resolve!: (value: T) => void, reject!: (reason: unknown) => void;
  const promise = new Promise<T>((ok, no) => { resolve = ok; reject = no; });
  return { promise, resolve, reject };
}
const run = (id: number, status = 'done') => tuningRun({ id, status, profile: 'default' });
const switchAwayAndBack = () => { store().setCurrentSession(piano(2)); store().setCurrentSession(piano(1)); };

describe("an error message does not follow to another piano", () => {
  beforeEach(() => { store().dismissFailure(); store().setCurrentSession(piano(1)); });

  it.each([
    ['a failed load', async () => { runs.mockRejectedValueOnce(new Error('down')); await store().loadTuningRuns(); }],
    ['a method that didn’t start', async () => { vi.mocked(api.createTuningRun).mockRejectedValueOnce(new Error('down')); await store().startTuningRun('entropy'); }],
    ['a failed clear', async () => { vi.mocked(api.resetSessionRecordings).mockRejectedValueOnce(new Error('down')); await store().resetRecordings(1); }],
    ['a failed playback', async () => { store().reportPianoError(1, 'down'); }],
  ])('%s is taken down on leaving', async (_, happen) => {
    await happen();
    expect(store().failure).not.toBeNull();
    store().setCurrentSession(piano(2));
    expect(store()).toMatchObject({ failure: null, error: null });
  });

  it.each([
    ['a load', runs, () => store().loadTuningRuns()],
    ['a method start', vi.mocked(api.createTuningRun), () => store().startTuningRun('entropy')],
    ['a clear', vi.mocked(api.resetSessionRecordings), () => store().resetRecordings(1)],
  ] as const)('the late failure of %s isn’t shown', async (_, mock, start) => {
    const reply = deferred<never>();
    mock.mockReturnValueOnce(reply.promise);
    const going = start();
    store().setCurrentSession(piano(2));
    reply.reject(new Error('down'));
    await going;
    expect(store()).toMatchObject({ failure: null, error: null });
  });

  it('nor is a playback failure reported for a piano that was left', () => {
    store().setCurrentSession(piano(2));
    store().reportPianoError(1, 'down');
    expect(store().failure).toBeNull();
  });

  it('one that is not about the open piano stays', () => {
    store().setError('Recording of MIDI 60 wasn’t saved: down');
    store().setCurrentSession(piano(2));
    expect(store().error).toBe('Recording of MIDI 60 wasn’t saved: down');
  });
});

it('polling asks for results and curves only when they can have changed', async () => {
  const [status, results] = [vi.mocked(api.getAnalysisStatus), vi.mocked(api.getAnalysisResults)];
  store().setCurrentSession(piano(1));
  useSessionStore.setState({ keyStatuses: { 60: 'analyzing' }, analysisResultsLoaded: true, tuningRunsLoaded: true });
  results.mockReset().mockResolvedValue([]);
  vi.mocked(api.getRecordings).mockReset().mockResolvedValue([]);
  runs.mockReset().mockResolvedValue([]);
  status.mockReset().mockResolvedValue({ '60': 'analyzing' });
  await store().pollWork();
  expect([results.mock.calls.length, runs.mock.calls.length]).toEqual([0, 0]);
  status.mockResolvedValue({ '60': 'done' });
  await store().pollWork();
  expect([results.mock.calls.length, runs.mock.calls.length]).toEqual([1, 0]);
  useSessionStore.setState({ tuningRuns: [tuningRun({ id: 1, status: 'running' })] });
  await store().pollWork();
  expect([results.mock.calls.length, runs.mock.calls.length]).toEqual([1, 1]);
});

it('polling asks again for what failed to load, also when no status changes any more', async () => {
  const mocks = [vi.mocked(api.getAnalysisResults), runs, vi.mocked(api.getTuningProgress)];
  const calls = () => mocks.map((m) => m.mock.calls.length);
  store().setCurrentSession(piano(1));
  vi.mocked(api.getRecordings).mockReset().mockResolvedValue([]);
  vi.mocked(api.getAnalysisStatus).mockReset().mockResolvedValue({ '60': 'done', '61': 'analyzing' });
  for (const m of mocks) m.mockReset().mockResolvedValue([]);
  await store().refreshPiano();
  for (const m of mocks) m.mockClear().mockRejectedValueOnce(new Error('down'));
  await Promise.all([store().loadAnalysisResults(), store().loadTuningRuns(), store().loadTuningMarks()]);
  await store().pollWork();
  expect(calls()).toEqual([2, 2, 2]);
  await store().pollWork();
  expect(calls()).toEqual([2, 2, 2]);
});

describe('an old reply does not overwrite newer data', () => {
  beforeEach(() => {
    store().setCurrentSession(piano(3));
    store().setCurrentSession(piano(1));
    vi.mocked(api.getAnalysisStatus).mockReset();
    vi.mocked(api.getAnalysisResults).mockReset().mockResolvedValue([]);
    vi.mocked(api.getRecordings).mockReset().mockResolvedValue([]);
    runs.mockReset();
  });
  const take = { id: 1, midi_note: 60, updated_at: 'v1' } as Recording;

  it.each([['switching away and back', switchAwayAndBack], ['clearing the recordings', async () => {
    vi.mocked(api.resetSessionRecordings).mockResolvedValueOnce(undefined);
    await store().resetRecordings(1);
  }]])('after %s', async (_, leave) => {
    const status = deferred<Record<string, string>>(), takes = deferred<Recording[]>(), history = deferred<TuningRun[]>();
    vi.mocked(api.getAnalysisStatus).mockReturnValueOnce(status.promise);
    vi.mocked(api.getRecordings).mockReturnValueOnce(takes.promise);
    runs.mockReturnValueOnce(history.promise);
    const going = store().refreshPiano();
    await leave();
    status.resolve({ '60': 'done' });
    takes.resolve([take]);
    history.resolve([run(1)]);
    await going;
    expect(store()).toMatchObject({ keyStatuses: {}, recordingVersions: {}, tuningRuns: [] });
  });

  it('after a new take, which also replaces what was on screen about the old one', async () => {
    useSessionStore.setState({ keyStatuses: { 60: 'done' }, analysisResults: { 60: {} as never } });
    const takes = deferred<Recording[]>();
    vi.mocked(api.getRecordings).mockReturnValueOnce(takes.promise);
    const going = store().loadAnalysisResults();
    store().recordingSaved(60, 'v2');
    takes.resolve([take]);
    await going;
    expect(store()).toMatchObject({ keyStatuses: { 60: 'analyzing' }, analysisResults: {}, recordingVersions: { 60: 'v2' } });
  });

  it('when a later request of the same piano was answered first', async () => {
    const early = deferred<TuningRun[]>();
    runs.mockReturnValueOnce(early.promise).mockResolvedValueOnce([run(2)]);
    const going = store().loadTuningRuns();
    await store().loadTuningRuns();
    early.resolve([run(1)]);
    await going;
    expect(store().tuningRuns).toEqual([run(2)]);
  });

  it('but a reply is used while a later request is still on its way', async () => {
    runs.mockResolvedValueOnce([run(1)]).mockReturnValueOnce(deferred<TuningRun[]>().promise);
    const first = store().loadTuningRuns();
    void store().loadTuningRuns();
    await first;
    expect(store().tuningRuns).toEqual([run(1)]);
  });
});

describe('the choice for tuning', () => {
  const curve = () => chosen('tune_to')(store());
  beforeEach(() => { vi.mocked(api.updateSession).mockReset(); store().setError(null); store().setCurrentSession(session({ tune_to: 'modelled_b' })); });

  it('is on screen at once, sent in order, and a piano asked for earlier does not undo it', async () => {
    const [first, second, old] = [deferred<Session>(), deferred<Session>(), deferred<Session>()];
    vi.mocked(api.updateSession).mockReturnValueOnce(first.promise).mockReturnValueOnce(second.promise);
    vi.mocked(api.getSession).mockReturnValueOnce(old.promise);
    const loading = store().reloadPiano();
    void store().chooseTuning({ tune_to: 'railsback_pfd' });
    const done = store().chooseTuning({ tune_to: 'equal_temperament' });
    expect(curve()).toBe('equal_temperament');
    await Promise.resolve();
    expect(api.updateSession).toHaveBeenCalledTimes(1);
    first.resolve(session({ tune_to: 'railsback_pfd' }));
    await vi.waitFor(() => expect(api.updateSession).toHaveBeenCalledTimes(2));
    expect(curve()).toBe('equal_temperament');
    second.resolve(session({ tune_to: 'equal_temperament' }));
    await done;
    old.resolve(session({ tune_to: 'modelled_b' }));
    await loading;
    expect(curve()).toBe('equal_temperament');
  });

  it('goes back to what the server has when saving fails, says so, and can be tried again', async () => {
    vi.mocked(api.updateSession).mockRejectedValueOnce(new api.ApiError(500, 'down'));
    await store().chooseTuning({ tune_to: 'equal_temperament' });
    expect(curve()).toBe('modelled_b');
    expect(store().failure?.title).toMatch(/wasn’t saved/);
    vi.mocked(api.updateSession).mockResolvedValueOnce(session({ tune_to: 'equal_temperament' }));
    store().failure!.retry!();
    await vi.waitFor(() => expect(store().choosing).toEqual({}));
    expect(curve()).toBe('equal_temperament');
  });

  it("is only kept here on somebody else's piano, also after opening it again", async () => {
    const theirs = session({ id: 77, mine: false, tune_to: 'modelled_b' });
    store().setCurrentSession(theirs);
    await store().chooseTuning({ stretch: 'wide' });
    store().setCurrentSession(theirs);
    expect(chosen('stretch')(store())).toBe('wide');
    expect(curve()).toBe('modelled_b');
    expect(api.updateSession).not.toHaveBeenCalled();
  });
});

describe('a mark saved late', () => {
  beforeEach(() => store().setCurrentSession(piano(1)));
  const mark = { session_id: 1, midi_note: 60, string: 'centre', cents: 0.4 } as StringTuning;

  it('stays when an older list arrives after it, and never shows on another piano', async () => {
    const list = deferred<StringTuning[]>();
    vi.mocked(api.getTuningProgress).mockReturnValueOnce(list.promise);
    vi.mocked(api.markString).mockResolvedValueOnce(mark);
    const loading = store().loadTuningMarks();
    await store().saveMark(60, 'centre', { cents: 0.4 });
    list.resolve([]);
    await loading;
    expect(store().tuningMarks).toEqual([mark]);

    const reply = deferred<StringTuning>();
    vi.mocked(api.markString).mockReturnValueOnce(reply.promise);
    const saving = store().saveMark(60, 'centre', { cents: 0.4 });
    store().setCurrentSession(piano(2));
    reply.resolve(mark);
    await saving;
    expect(store().tuningMarks).toEqual([]);
  });
});

describe('a method run that was asked for', () => {
  beforeEach(() => { store().setCurrentSession(piano(3)); store().setCurrentSession(piano(1)); runs.mockReset(); vi.mocked(api.createTuningRun).mockReset(); });

  it('is not added when its answer comes after the recordings were cleared', async () => {
    const reply = deferred<TuningRun>();
    vi.mocked(api.createTuningRun).mockReturnValueOnce(reply.promise);
    vi.mocked(api.resetSessionRecordings).mockResolvedValueOnce(undefined);
    const going = store().startTuningRun('entropy');
    await store().resetRecordings(1);
    reply.resolve(run(1, 'pending'));
    await going;
    expect(store().tuningRuns).toEqual([]);
  });

  it('is not dropped again by a list that was asked for before it', async () => {
    useSessionStore.setState({ tuningRunsLoaded: true });
    const list = deferred<TuningRun[]>();
    runs.mockReturnValueOnce(list.promise);
    vi.mocked(api.createTuningRun).mockResolvedValueOnce(run(1, 'pending'));
    const loading = store().loadTuningRuns();
    await store().startTuningRun('entropy');
    list.resolve([]);
    await loading;
    expect(store().tuningRuns).toEqual([run(1, 'pending')]);
  });

  it('before the first list arrived, asks for the list again, so that it still counts as loaded', async () => {
    runs.mockReturnValueOnce(deferred<TuningRun[]>().promise).mockResolvedValueOnce([run(1)]);
    vi.mocked(api.createTuningRun).mockResolvedValueOnce(run(1));
    void store().loadTuningRuns();
    await store().startTuningRun('entropy');
    await vi.waitFor(() => expect(store().tuningRunsLoaded).toBe(true));
  });
});

describe('a piano that is slow to be created', () => {
  beforeEach(() => store().setCurrentSession(piano(1)));

  it('does not take over from one opened in the meantime', async () => {
    const reply = deferred<Session>();
    vi.mocked(api.createSession).mockReturnValueOnce(reply.promise);
    vi.mocked(api.getSession).mockResolvedValueOnce(piano(2));
    runs.mockResolvedValue([]);
    const creating = store().createSession({ name: 'x', key_min: 21, key_max: 108, a4_hz: 440, private: false });
    await store().openPiano(2);
    reply.resolve(piano(9));
    expect(await creating).toEqual(piano(9));
    expect(store().currentSession).toEqual(piano(2));
    expect(store().sessions[0]).toEqual(piano(9));
  });
});

describe("trying on somebody else's piano", () => {
  // A piano of its own for every test: what is tried stays until the page is reloaded.
  let id = 100;
  const theirs = () => session({ id, mine: false });
  const pending = (runId: number) => tuningRun({ id: runId, status: 'pending', profile: 'default' });
  beforeEach(() => {
    id++;
    store().setCurrentSession(theirs());
    vi.stubGlobal('URL', Object.assign(URL, { createObjectURL: () => 'blob:tried', revokeObjectURL: () => {} }));
    runs.mockReset().mockResolvedValue([]);
    for (const f of [api.getAnalysisStatus, api.getAnalysisResults, api.getRecordings, api.getTuningProgress, api.getTuningRun, api.markString, api.createTuningRun]) vi.mocked(f).mockReset();
    vi.mocked(api.getAnalysisStatus).mockResolvedValue({ '60': 'done' });
    vi.mocked(api.getAnalysisResults).mockResolvedValue([]);
    vi.mocked(api.getRecordings).mockResolvedValue([]);
    vi.mocked(api.getTuningProgress).mockResolvedValue([]);
  });

  it('shows a tried take over the stored one, also after loading again and coming back', async () => {
    const result = { f0_hz: 262 } as AnalysisResult;
    store().takeTried(id, new Blob(), { midi_note: 60, status: 'suspect', snr_db: null, result });
    store().takeTried(id, new Blob(), { midi_note: 61, status: 'done', snr_db: null, result });
    const shown = { keyStatuses: { 60: 'suspect', 61: 'done' }, analysisResults: { 60: result, 61: result }, triedOnly: [61] };
    expect(store()).toMatchObject({ ...shown, keyStatuses: { 61: 'done' }, triedOnly: [60, 61] });
    await store().refreshPiano();
    expect(store()).toMatchObject(shown);
    store().setCurrentSession(piano(1));
    store().setCurrentSession(theirs());
    await store().refreshPiano();
    expect(store()).toMatchObject(shown);
    // Once it is their own, only what is stored counts.
    useSessionStore.setState({ currentSession: session({ id }) });
    await store().refreshPiano();
    expect(store()).toMatchObject({ keyStatuses: { 60: 'done' }, triedOnly: [] });
    expect(store().analysisResults).toEqual({});
  });

  it('keeps marks and strings here, without asking the server', async () => {
    const stored = { session_id: id, midi_note: 70, string: 'left' } as StringTuning;
    vi.mocked(api.getTuningProgress).mockResolvedValue([stored]);
    await store().loadTuningMarks();
    expect(await store().saveMark(60, 'centre', { cents: 0.4 })).toBe(true);
    await store().loadTuningMarks();
    expect(store().tuningMarks).toMatchObject([stored, { midi_note: 60, string: 'centre', cents: 0.4, target_cents: null }]);
    expect(api.markString).not.toHaveBeenCalled();
    await store().clearMarks(theirs());
    await store().loadTuningMarks();
    expect(store().tuningMarks).toEqual([]);
    store().tryLayout(theirs(), { single_string_max: 30, double_string_max: 50 });
    store().setCurrentSession(theirs());
    expect(store().currentSession).toMatchObject({ single_string_max: 30, double_string_max: 50 });
  });

  it('keeps a trial run beside the list, asks for it until it is done, and drops one the server forgot', async () => {
    useSessionStore.setState({ tuningRunsLoaded: true });
    vi.mocked(api.createTuningRun).mockResolvedValueOnce(pending(-5));
    await store().startTuningRun('entropy');
    vi.mocked(api.getTuningRun).mockResolvedValueOnce(run(-5));
    runs.mockResolvedValue([tuningRun({ id: 4, algorithm: 'modelled_b' })]);
    await store().loadTuningRuns();
    await store().loadTuningRuns();
    expect(store().tuningRuns.map((r) => [r.id, r.status])).toEqual([[4, 'done'], [-5, 'done']]);
    expect(api.getTuningRun).toHaveBeenCalledTimes(1);
    vi.mocked(api.createTuningRun).mockResolvedValueOnce(pending(-6));
    await store().startTuningRun('entropy');
    vi.mocked(api.getTuningRun).mockRejectedValueOnce(new api.ApiError(404, 'gone'));
    await store().loadTuningRuns();
    expect(store().tuningRuns.map((r) => r.id)).toEqual([4, -5]);
  });

  it('a trial run on their own piano means that the session has ended: it is not taken for a saved one', async () => {
    const ended = vi.fn();
    api.onSignedOut(ended);
    store().setCurrentSession(piano(1));
    vi.mocked(api.createTuningRun).mockResolvedValueOnce(pending(-7));
    expect(await store().startTuningRun('entropy')).toBe(false);
    expect(ended).toHaveBeenCalledTimes(1);
    expect(store().tuningRuns).toEqual([]);
    expect(store().failure).toMatchObject({ hint: 'Sign in to save.', retry: expect.any(Function) });
  });
});

describe('a private piano', () => {
  const secret = session({ id: 7, private: true });
  const gone = () => new api.ApiError(404, 'Session not found');
  const ended = vi.fn();
  beforeEach(() => {
    ended.mockReset();
    api.onSignedOut(ended);
    vi.mocked(api.getMe).mockReset();
    vi.mocked(api.getSession).mockReset().mockRejectedValue(gone());
    vi.mocked(api.getSessions).mockReset().mockResolvedValue([]);
    for (const f of [api.getAnalysisStatus, api.getAnalysisResults, api.getRecordings, api.getTuningProgress, api.getTuningRuns]) vi.mocked(f).mockReset().mockRejectedValue(gone());
    store().setCurrentSession(secret);
    useSessionStore.setState({ sessions: [secret, piano(1)], pianoStatus: 'ready', keyStatuses: { 60: 'done' } });
  });

  it('is off the screen at once after signing out, also when the list cannot be loaded or an older one comes in late', async () => {
    const old = deferred<Session[]>();
    vi.mocked(api.getSessions).mockReturnValueOnce(old.promise).mockRejectedValueOnce(new Error('down'));
    const loading = store().loadSessions();
    const changed = store().accountChanged(false);
    expect(store()).toMatchObject({ sessions: [{ id: 1 }], currentSession: null, pianoStatus: 'notfound', keyStatuses: {} });
    old.resolve([secret]);
    await Promise.all([loading, changed]);
    expect(store().sessions.map((p) => p.id)).toEqual([1]);
  });

  it('stays while its user is asked, once, to sign in again when the session has ended', async () => {
    vi.mocked(api.getMe).mockResolvedValue({ username: null });
    await Promise.all([store().reloadPiano(), store().refreshPiano()]);
    await vi.waitFor(() => expect(ended).toHaveBeenCalledTimes(1));
    await store().reloadPiano();
    expect(ended).toHaveBeenCalledTimes(1);
    expect(store()).toMatchObject({ currentSession: { id: 7 }, pianoStatus: 'ready', failure: null });
  });

  it('goes when it is not of the account that is signed in now', async () => {
    vi.mocked(api.getMe).mockResolvedValue({ username: 'bert' });
    await store().reloadPiano();
    await vi.waitFor(() => expect(store()).toMatchObject({ currentSession: null, pianoStatus: 'notfound', keyStatuses: {} }));
    expect(ended).not.toHaveBeenCalled();
  });

  it('opens from its address once its user has signed in', async () => {
    useSessionStore.setState({ sessions: [], currentSession: null });
    await store().openPiano(7);
    expect(store().pianoStatus).toBe('notfound');
    vi.mocked(api.getSession).mockResolvedValue(secret);
    vi.mocked(api.getAnalysisStatus).mockResolvedValue({});
    for (const f of [api.getAnalysisResults, api.getRecordings, api.getTuningProgress, api.getTuningRuns]) vi.mocked(f).mockResolvedValue([]);
    await store().accountChanged(true);
    await vi.waitFor(() => expect(store()).toMatchObject({ currentSession: { id: 7 }, pianoStatus: 'ready' }));
  });
});
