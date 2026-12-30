import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen, fireEvent, act, waitFor, within } from '@testing-library/react';
import { MemoryRouter } from 'react-router';
import * as api from '../../api/client';
import { offeredIds, recommendedId, REFERENCE_ID } from '../../methods';
import { useProfiles } from '../../stores/profiles';
import { chosen, useSessionStore } from '../../stores/session';
import { session, tuningRun, noteAccount } from '../../test/factories';
import { profilesFixture } from '../../test/fixtures';
import type { AnalysisResult, KeyStatus, TuningRun } from '../../types';
import { useCompareChoice } from './compareChoice';
import AnalysisPanel from './AnalysisPanel';

vi.mock('../../api/client', async (orig) => ({
  ...(await orig<typeof import('../../api/client')>()),
  createTuningRun: vi.fn(), analyzeRecording: vi.fn(), getAnalysisStatus: vi.fn(), getAnalysisResults: vi.fn(),
  getRecordings: vi.fn(), getTuningRuns: vi.fn(), getProfiles: vi.fn(), updateSession: vi.fn(),
}));

const piano = session({ name: 'P' });
const fit = () => recommendedId() as string;
const run = (id: number, algorithm: string, over: Partial<TuningRun> = {}): TuningRun => tuningRun({
  id, algorithm, created_at: '2026-01-01T10:00:00', deviations_json: { '60': 1 }, out_of_date: false, profile: 'default', ...over,
});
const allDone = () => offeredIds().map((a, i) => run(i + 1, a));
const result = (over: Partial<AnalysisResult>) => ({ f0_hz: 261.6, cents_deviation: -2.7, f0_estimated: false, f0_margin_cents: 0.4, error_message: null, ...over }) as AnalysisResult;

const show = () => render(<MemoryRouter><AnalysisPanel /></MemoryRouter>);
const click = (el: HTMLElement) => act(async () => { fireEvent.click(el); });
const chips = () => screen.getByRole('group', { name: 'Curves on the chart' });
const toggle = (name: string | RegExp) => within(chips()).getByRole('button', { name });
const values = () => screen.getByRole('list', { name: 'Values at C4' });
const info = async (name: string) => { await click(toggle(`About ${name}`)); return screen.getByRole('dialog', { name: `About ${name}` }); };
const status = () => screen.getByRole('status');
const field = () => screen.getByRole('region', { name: 'Selected note' });

beforeEach(() => {
  localStorage.clear();
  vi.resetAllMocks();
  vi.mocked(api.getTuningRuns).mockResolvedValue([]);
  vi.mocked(api.getProfiles).mockResolvedValue(profilesFixture);
  vi.mocked(api.createTuningRun).mockResolvedValue(run(99, 'entropy', { status: 'running' }));
  useProfiles.setState({ list: profilesFixture });
  useCompareChoice.setState({ byPiano: {} });
  vi.mocked(api.updateSession).mockImplementation(async (_id, change) => ({ ...useSessionStore.getState().currentSession!, ...change }) as never);
  const keyStatuses: Record<number, KeyStatus> = {};
  for (let m = 55; m < 70; m++) keyStatuses[m] = 'done';
  useSessionStore.setState({
    currentSession: piano, keyStatuses, analysisResults: {}, recordingVersions: {}, tuningRuns: allDone(),
    tuningRunsLoaded: true, analysisResultsLoaded: true, selectedMidi: 60, error: null,
  });
});

describe('the state of the curves and what to do about it', () => {
  it('says loading, no curves yet or why a method failed, and Try again asks for every method', async () => {
    useSessionStore.setState({ tuningRuns: [], tuningRunsLoaded: false });
    const { unmount } = show();
    expect(status()).toHaveTextContent('Loading curves…');
    act(() => useSessionStore.setState({ tuningRunsLoaded: true }));
    expect(status()).toHaveTextContent('No curves yet');
    expect(screen.getByRole('button', { name: 'Calculate' })).toBeInTheDocument();
    expect(screen.getByText(/Press Calculate to make curves/)).toBeInTheDocument();
    unmount();
    useSessionStore.setState({ tuningRuns: [run(1, 'entropy', { status: 'failed', error_message: 'not enough notes', deviations_json: null })] });
    vi.mocked(api.createTuningRun).mockRejectedValueOnce(new Error('A run is already active'));
    show();
    expect(status()).toHaveTextContent('Entropy, per-octave limits (Szwajcowski & Pilch) failed: not enough notes');
    await click(screen.getByRole('button', { name: 'Try again' }));
    expect(useSessionStore.getState().error).toBe('A run is already active');
  });

  it('Recalculate first measures the out-of-date notes again, then runs every method, keeping the old curve', async () => {
    vi.useFakeTimers();
    try {
      const stale = (id: number, out: boolean) => ({ ...result({}), id, recording_id: id, out_of_date: out });
      const statuses = (st: string) => Object.fromEntries(Array.from({ length: 15 }, (_, i) => [String(55 + i), i < 1 ? st : 'done']));
      vi.mocked(api.analyzeRecording).mockResolvedValue({});
      vi.mocked(api.getAnalysisStatus).mockResolvedValue(statuses('analyzing'));
      vi.mocked(api.getAnalysisResults).mockResolvedValue([stale(1, false)]);
      vi.mocked(api.getRecordings).mockResolvedValue([{ id: 1, midi_note: 55, updated_at: '2026-01-01T09:00:00' }] as never);
      vi.mocked(api.createTuningRun).mockImplementation(async (_, alg) => run(50 + offeredIds().indexOf(alg), alg, { status: 'running' }));
      useSessionStore.setState({ analysisResults: { 55: stale(1, true) } });
      show();
      expect(status()).toHaveTextContent('Curves out of date: the calculation has changed');
      await click(screen.getByRole('button', { name: 'Recalculate' }));
      expect(status()).toHaveTextContent('Measuring notes again 0/1…');
      expect(api.createTuningRun).not.toHaveBeenCalled();
      vi.mocked(api.getAnalysisStatus).mockResolvedValue(statuses('done'));
      await act(async () => { await vi.advanceTimersByTimeAsync(2100); });
      expect(vi.mocked(api.createTuningRun).mock.calls.map((c) => c[1])).toEqual(offeredIds());
      expect(values()).toHaveTextContent(/Tune to\+1\.0¢/);
    } finally {
      vi.useRealTimers();
    }
  });

  it('starts no further methods once another piano was opened', async () => {
    let reply!: (r: TuningRun) => void;
    vi.mocked(api.createTuningRun).mockImplementationOnce(() => new Promise((resolve) => { reply = resolve; }));
    useSessionStore.setState({ tuningRuns: [run(1, fit(), { out_of_date: true })] });
    show();
    await click(screen.getByRole('button', { name: 'Recalculate' }));
    act(() => { for (const id of [2, 1]) useSessionStore.getState().setCurrentSession({ ...piano, id }); });
    await act(async () => { reply(run(9, offeredIds()[0], { status: 'running' })); });
    expect(api.createTuningRun).toHaveBeenCalledTimes(1);
  });
});

describe('which curves are drawn, and which Tune follows', () => {
  it('draws the recommended method at first, the others folded away; the choice is kept for the piano', async () => {
    const { unmount } = show();
    expect(toggle(/^Zweving curve/)).toHaveAttribute('aria-pressed', 'true');
    await click(toggle(/^Other methods/));
    await click(toggle('PFD'));
    expect(useCompareChoice.getState().byPiano[1]).toEqual([fit(), 'railsback_pfd']);
    await click(toggle(/^2:1 octaves: PFD/));
    await click(toggle(/^Zweving curve/));
    unmount();
    show();
    expect(screen.getByText('No curves shown')).toBeInTheDocument();
  });

  it('"Use for tuning" sets the same choice as on Tune; a hidden curve stays named, with its value in the bar', async () => {
    show();
    await screen.findByRole('radio', { name: 'Normal' });
    const chip = (name: string) => toggle(`About ${name}`).closest('li')!;
    expect(chip('Zweving curve')).toHaveTextContent('Used for tuning');
    await click(within(await info('Generic stretch')).getByRole('button', { name: /^Use for tuning/ }));
    expect(chosen('tune_to')(useSessionStore.getState())).toBe(REFERENCE_ID);
    expect(chip('Generic stretch')).toHaveTextContent('Used for tuning');
    expect(chip('Zweving curve')).not.toHaveTextContent('Used for tuning');
    // Another method, not drawn: its chip is there, and Tune to has its value.
    act(() => useSessionStore.setState({ currentSession: { ...piano, tune_to: 'railsback_pfd' } }));
    expect(toggle(/^2:1 octaves: PFD/)).toHaveAttribute('aria-pressed', 'false');
    expect(chip('2:1 octaves: PFD')).toHaveTextContent('Used for tuning');
    expect(values()).toHaveTextContent(/Tune to\+1\.0¢/);
  });

  it('the panel of a curve says how it stands, closes with Escape and gives the focus back', async () => {
    useSessionStore.setState({ tuningRuns: [run(1, fit(), { out_of_date: true })] });
    show();
    const panel = await info('Zweving curve');
    expect(panel).toHaveFocus();
    expect(panel).toHaveTextContent('out of date');
    expect(within(panel).getByRole('button', { name: /^Recalculate/ })).toBeInTheDocument();
    fireEvent.keyDown(panel, { key: 'Escape' });
    expect(screen.queryByRole('dialog')).toBeNull();
    expect(toggle('About Zweving curve')).toHaveFocus();
  });
});

describe('a method that was never calculated', () => {
  it('stands among the other methods with Calculate, which starts only it', async () => {
    useSessionStore.setState({ tuningRuns: allDone().filter((r) => r.algorithm !== 'cri') });
    vi.mocked(api.createTuningRun).mockResolvedValue(run(99, 'cri', { status: 'running', deviations_json: null }));
    show();
    await click(toggle('Other methods'));
    const list = screen.getByRole('dialog', { name: 'Other methods' });
    expect(list).toHaveTextContent('No curve yet.');
    await click(within(list).getByRole('button', { name: /^Calculate:/ }));
    expect(vi.mocked(api.createTuningRun).mock.calls).toEqual([[1, 'cri']]);
    expect(list).toHaveTextContent('Calculating…');
  });
});

describe('stretch presets', () => {
  it('a preset with no run starts the method, draws it and is remembered; a finished one is used at once', async () => {
    useCompareChoice.setState({ byPiano: { 1: [] } });
    useSessionStore.setState({ tuningRuns: [...allDone(), run(20, fit(), { profile: 'wide' })] });
    show();
    const radio = await screen.findByRole('radio', { name: 'Wide' });
    await click(radio);
    expect(api.createTuningRun).not.toHaveBeenCalled();
    expect(toggle(/^Zweving curve/)).toHaveAttribute('aria-pressed', 'true');
    expect(await info('Zweving curve')).toHaveTextContent('Zweving curve · Wide');
    await click(screen.getByRole('radio', { name: 'Mild' }));
    expect(api.createTuningRun).toHaveBeenCalledWith(1, fit(), 'mild');
    expect(chosen('stretch')(useSessionStore.getState())).toBe('mild');
    expect(screen.queryByRole('combobox', { name: /profile/i })).toBeNull();
  });

  it('"Even bass" keeps the stretch, and "Show all" draws the other stretches too', async () => {
    useSessionStore.setState({ tuningRuns: [...allDone(), run(20, fit(), { profile: 'wide' })] });
    show();
    await click(await screen.findByRole('radio', { name: 'Wide' }));
    await click(within(await info('Zweving curve')).getByRole('button', { name: 'Show all stretches' }));
    expect(screen.getByRole('button', { name: 'Show all stretches' })).toHaveAttribute('aria-pressed', 'true');
    expect(within(chips()).getAllByRole('listitem').map((l) => l.textContent)).toContainEqual(expect.stringMatching(/^Normal/));
    await click(screen.getByRole('button', { name: 'Even bass' }));
    expect(chosen('stretch')(useSessionStore.getState())).toBe('wide_even');
  });
});

describe('the selected note', () => {
  const asRecorded = () => within(values()).getByText('As recorded').closest('li')!;

  it('can be chosen with the arrow keys, and waits when its recording did not pass, saying why once', async () => {
    useSessionStore.setState({
      keyStatuses: { 60: 'done', 61: 'suspect' },
      analysisResults: { 61: result({ error_message: 'Too few overtones were found.' }) },
      tuningRuns: [run(1, fit(), { deviations_json: { '60': 1 }, notes: { '61': noteAccount({ status: 'excluded', has_deviation: false, doubtful: 'Too few overtones were found.', reasons: [{ code: 'doubtful_recording', text: 'doubtful recording' }] }) } })],
    });
    show();
    expect(field()).toHaveAttribute('data-state', 'act');
    fireEvent.keyDown(screen.getByRole('slider'), { key: 'ArrowRight' });
    expect(useSessionStore.getState().selectedMidi).toBe(61);
    expect(field()).toHaveAttribute('data-state', 'wait');
    expect(field()).toHaveTextContent('Recording doubtful');
    expect(field().textContent!.match(/Too few overtones/g)).toHaveLength(1);
    expect(await info('Zweving curve')).toHaveTextContent('Left out: doubtful recording');
  });

  it('has a remark when two of its strings differ', () => {
    useSessionStore.setState({ analysisResults: { 60: result({ unison_split_cents: 10.6 }) } });
    show();
    expect(field()).toHaveAttribute('data-state', 'act');
    expect(field()).toHaveTextContent('RemarkTwo strings of this note are about 11 cents apart');
  });

  it.each([
    ['an estimate with its margin', { f0_estimated: true, f0_margin_cents: 3.8 }, /Estimated.*≈ −2\.7 ± 4¢/],
    ['a margin under 1 cent', {}, /As recorded−2\.7¢/],
    ['an unknown margin', { f0_margin_cents: null }, /−2\.7 ± unknown/],
    ['no measurement', { f0_hz: null, cents_deviation: null }, /As recorded–/],
  ])('shows %s', (_, over, words) => {
    useSessionStore.setState({ analysisResults: { 60: result(over) } });
    show();
    expect(asRecorded()).toHaveTextContent(words);
  });
});

it('an About link opens that method\'s explanation, and the texts come from the method list', async () => {
  show();
  await click(within(await info('Zweving curve')).getByRole('link', { name: 'About Zweving curve' }));
  const block = screen.getByRole('article', { name: 'Zweving curve' });
  expect(block).toHaveTextContent(/Good when/);
  await waitFor(() => expect(within(block).getByRole('button')).toHaveFocus());
  const about = screen.getByRole('region', { name: 'About the methods' });
  expect(within(about).getAllByRole('article')).toHaveLength(5);
  expect(about).toHaveTextContent(/Which one to use\?.*Piano strings are stiff/);
});

describe('the two graphs', () => {
  it('Stiffness hides the stretch and the chips, and the bar gives B', async () => {
    useSessionStore.setState({
      analysisResults: { 60: result({ B: 3.04e-4, algorithm_B: 'pfd' }) },
      tuningRuns: [run(1, fit(), { notes: { '60': noteAccount({ model_B: 3.09e-4 }) } })],
    });
    show();
    expect(screen.getByRole('button', { name: 'As recorded' })).toHaveAttribute('aria-pressed', 'false');
    await click(screen.getByRole('radio', { name: 'Stiffness' }));
    expect(screen.queryByRole('group', { name: 'Curves on the chart' })).toBeNull();
    expect(screen.queryByRole('radiogroup', { name: 'Stretch' })).toBeNull();
    expect(screen.queryByRole('button', { name: 'As recorded' })).toBeNull();
    expect(values()).toHaveTextContent('Measured stiffness (B)0.000304Stiffness line0.000309');
    expect(screen.getByRole('slider')).toHaveAttribute('aria-valuetext', 'C4, measured stiffness 0.000304');
  });

  it('In tune? says how many notes are out of tune, and the bar what is wrong with the selected one', async () => {
    const flat = Object.fromEntries(Array.from({ length: 25 }, (_, i) => [String(48 + i), 0]));
    const notes = Object.keys(flat).map(Number);
    useSessionStore.setState({
      keyStatuses: Object.fromEntries(notes.map((m) => [m, 'done' as const])),
      analysisResults: Object.fromEntries(notes.map((m) => [m, result({ cents_deviation: m === 60 ? -9 : 0, unison_split_cents: m === 64 ? 8 : null })])),
      tuningRuns: ['mild', 'default', 'wide'].map((profile, i) => run(i + 1, fit(), { profile, deviations_json: flat })),
    });
    show();
    await click(screen.getByRole('radio', { name: 'In tune?' }));
    expect(screen.getByRole('heading', { name: '2 notes out of tune' })).toBeInTheDocument();
    expect(field()).toHaveTextContent('about 9 cents too low for its octaves');
    act(() => useSessionStore.getState().setSelectedMidi(64));
    expect(field()).toHaveTextContent('Two strings of this note are about 8 cents apart');
    for (const slider of screen.getAllByRole('slider')) expect(slider).toHaveAttribute('aria-valuenow', '64');
  });

  it('In tune? without the least and the most stretch gives no answer, and calculates them', async () => {
    show();
    await click(screen.getByRole('radio', { name: 'In tune?' }));
    expect(screen.getByText('To check the notes, the Mild and Wide stretch have to be calculated first.')).toBeInTheDocument();
    expect(screen.queryByText(/out-of-tune|out of tune/)).toBeNull();
    expect(field()).toHaveTextContent('Not checked');
    // One run on your own piano brings the others along.
    await click(screen.getByRole('button', { name: 'Calculate' }));
    expect(vi.mocked(api.createTuningRun).mock.calls).toEqual([[1, fit(), 'mild']]);
  });

  it('there is no switch without curves', () => {
    useSessionStore.setState({ tuningRuns: [] });
    show();
    expect(screen.queryByRole('radio', { name: 'Stiffness' })).toBeNull();
  });
});
