import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen, fireEvent, waitFor, within } from '@testing-library/react';
import { MemoryRouter, Route, Routes, useLocation } from 'react-router';
import type { Session } from '../../types';

vi.mock('../../api/client', async (importOriginal) => ({
  ...(await importOriginal<typeof import('../../api/client')>()),
  getSessions: vi.fn(),
  getAnalysisStatus: vi.fn(async () => ({})),
  getTuningProgress: vi.fn(async () => []),
  createSession: vi.fn(),
  updateSession: vi.fn(),
  deleteSession: vi.fn(),
  clearTuningProgress: vi.fn(),
}));

import * as api from '../../api/client';
import { useSessionStore } from '../../stores/session';
import PianosPage from './PianosPage';
import FailureToast from '../../components/FailureToast';
import PianoDialogs from '../../components/PianoDialogs';
import { useAccount } from '../../stores/account';
import { usePianoDialog } from '../../stores/pianoDialog';
import { session } from '../../test/factories';

const piano = (id: number, extra: Partial<Session> = {}): Session =>
  session({ id, piano_make: 'Yamaha', recorded_count: 0, suspect_count: 0, last_activity_at: null, ...extra });

const overview = (extra: Partial<NonNullable<Session['overview']>> = {}) => ({ statuses: {}, no_pitch: [], curves: [], marks: [], ...extra });
const statuses = (n: number) => Object.fromEntries(Array.from({ length: n }, (_, i) => [String(21 + i), 'done']));

const Where: React.FC = () => <p data-testid="where">{useLocation().pathname}</p>;
function renderPage() {
  return render(
    <MemoryRouter initialEntries={['/']}>
      <Routes>
        <Route path="/" element={<PianosPage />} />
        <Route path="*" element={<Where />} />
      </Routes>
      <PianoDialogs />
      <FailureToast />
    </MemoryRouter>,
  );
}

beforeEach(() => {
  useAccount.setState({ username: 'anna' });
  usePianoDialog.getState().close();
  vi.mocked(api.clearTuningProgress).mockReset();
  vi.mocked(api.getSessions).mockReset();
  vi.mocked(api.getAnalysisStatus).mockReset().mockResolvedValue({});
  vi.mocked(api.createSession).mockReset();
  vi.mocked(api.updateSession).mockReset();
  vi.mocked(api.deleteSession).mockReset();
  vi.mocked(api.getTuningProgress).mockReset().mockResolvedValue([]);
  useSessionStore.setState({ sessions: [], sessionsStatus: 'idle', currentSession: null, error: null, failure: null });
});

describe('Pianos page states', () => {
  it('shows an empty state with one clear action', async () => {
    vi.mocked(api.getSessions).mockResolvedValue([]);
    renderPage();
    expect(await screen.findByRole('heading', { name: 'Add your first piano' })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'New piano' })).toBeInTheDocument();
  });

  it('shows a failure with Try again, in plain words, and recovers', async () => {
    vi.mocked(api.getSessions).mockRejectedValueOnce(new api.ApiError(500, 'Database is down'));
    renderPage();
    expect(await screen.findByRole('heading', { name: 'The pianos couldn’t be loaded' })).toBeInTheDocument();
    // Said once, in place: no toast beside it.
    expect(screen.queryByRole('alert')).toBeNull();
    // The server's own wording is only available behind "Technical detail".
    expect(screen.getByText('Database is down').closest('details')).not.toBeNull();
    expect(screen.getAllByRole('button', { name: 'Try again' })).toHaveLength(1);
    vi.mocked(api.getSessions).mockResolvedValueOnce([piano(1)]);
    fireEvent.click(screen.getByRole('button', { name: 'Try again' }));
    expect(await screen.findByRole('link', { name: 'Piano 1' })).toBeInTheDocument();
    // Names of pianos and owners stay out of a search engine's snippets.
    expect(screen.getByRole('link', { name: 'Piano 1' }).closest('[data-nosnippet]')).not.toBeNull();
  });

  it('keeps the pianos it has when a refresh fails, and offers Try again', async () => {
    useSessionStore.setState({ sessions: [piano(1)], sessionsStatus: 'ready' });
    vi.mocked(api.getSessions).mockRejectedValueOnce(new api.ApiError(0, 'Cannot reach the server.'));
    renderPage();
    expect(await screen.findByText(/may be out of date/)).toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'Piano 1' })).toBeInTheDocument();
  });
});

describe('the field and the rows', () => {
  it('puts the piano recorded on last in the field, and offers each piano its next step', async () => {
    vi.mocked(api.getSessions).mockResolvedValue([
      piano(1),
      piano(2, {
        recorded_count: 4, suspect_count: 2, last_activity_at: '2026-01-02T10:00:00',
        overview: overview({ statuses: { '60': 'done', '61': 'done', '62': 'suspect', '63': 'suspect' }, no_pitch: [63] }),
      }),
    ]);
    renderPage();
    const field = await screen.findByRole('region', { name: 'Last used piano' });
    expect(within(field).getByRole('heading', { name: 'Piano 2' })).toBeInTheDocument();
    expect(await within(field).findByRole('link', { name: 'Record 1 note again' })).toHaveAttribute('href', '/pianos/2/record?note=62');
    expect(field).toHaveTextContent('2 recordings OK · 1 doubtful · 1 not measured');
    const others = screen.getByRole('list', { name: 'Your pianos' });
    expect(await within(others).findByRole('link', { name: 'Start recording' })).toHaveAttribute('href', '/pianos/1/record');
    expect(within(others).getByRole('button', { name: 'Actions for Piano 1' })).toBeInTheDocument();
  });

  it('keeps your own pianos and those of others apart, and puts your own in the field', async () => {
    vi.mocked(api.getSessions).mockResolvedValue([
      piano(1, { mine: false, username: 'bert', last_activity_at: '2026-01-05T10:00:00' }),
      piano(2), piano(3, { last_activity_at: '2026-01-02T10:00:00' }),
    ]);
    renderPage();
    const field = await screen.findByRole('region', { name: 'Last used piano' });
    expect(within(field).getByRole('heading', { name: 'Piano 3' })).toBeInTheDocument();
    expect(within(screen.getByRole('list', { name: 'Your pianos' })).getByRole('link', { name: 'Piano 2' })).toBeInTheDocument();
    expect(within(screen.getByRole('list', { name: 'Pianos from others' })).getByRole('link', { name: 'Piano 1' })).toBeInTheDocument();
  });

  it('shows the example piano before newer ones, but not before the open one or before your own', async () => {
    const newer = '2026-01-05T10:00:00';
    const iowa = piano(10, { name: 'Iowa Steinway (samples)', mine: false });
    const shown = async (pianos: Session[], open: Session | null = null) => {
      useSessionStore.setState({ sessions: [], sessionsStatus: 'idle', currentSession: open });
      vi.mocked(api.getSessions).mockResolvedValue(pianos);
      const { unmount } = renderPage();
      const name = within(await screen.findByRole('region', { name: 'Last used piano' })).getByRole('heading').textContent;
      unmount();
      return name;
    };
    const other = piano(2, { mine: false, last_activity_at: newer });
    expect(await shown([other, iowa])).toBe(iowa.name);
    expect(await shown([other, iowa], other)).toBe('Piano 2');
    expect(await shown([iowa, piano(3)])).toBe('Piano 3');
    // Another installation's piano 10 is no example: the newest recording decides.
    expect(await shown([other, piano(10, { mine: false })])).toBe('Piano 2');
  });

  it('counts the tuned strings, and says so when the string layout is not confirmed', async () => {
    const marks = [{ midi_note: 69, string: 'left' }, { midi_note: 21, string: 'right' }] as const;
    const tuned = overview({ statuses: statuses(1), curves: ['modelled_b'], marks: [...marks] });
    vi.mocked(api.getSessions).mockResolvedValue([piano(1, { recorded_count: 1, overview: tuned })]);
    const { unmount } = renderPage();
    // A0 has one string, so its "right" mark does not count.
    expect(await screen.findByText(/of about 232 strings tuned/)).toHaveTextContent('1 of about 232');
    expect(screen.getByRole('button', { name: 'Strings per note' }).parentElement).toHaveTextContent('Assumed.');
    unmount();
    vi.mocked(api.getSessions).mockResolvedValue([piano(1, { single_string_max: 20, double_string_max: 108, overview: tuned })]);
    renderPage();
    expect(await screen.findByText(/of 176 strings tuned/)).toBeInTheDocument();
    expect(screen.queryByText(/Assumed/)).toBeNull();
  });
});

describe('coming back to the page', () => {
  it('says nothing about a kept piano until the list has been asked for again', async () => {
    const at = (n: number) => piano(1, { recorded_count: n, overview: overview({ statuses: statuses(n) }) });
    useSessionStore.setState({ sessions: [at(1)], sessionsStatus: 'ready' });
    let answer: (list: Session[]) => void = () => {};
    vi.mocked(api.getSessions).mockReturnValue(new Promise((resolve) => { answer = resolve; }));
    renderPage();
    expect(screen.getByRole('link', { name: 'Piano 1' })).toBeInTheDocument();
    expect(screen.queryByText(/recordings? OK/)).toBeNull();
    answer([at(2)]);
    expect(await screen.findByText(/2 recordings OK/)).toBeInTheDocument();
  });
});

describe('delete confirmation', () => {
  async function openDelete(p = piano(1, { recorded_count: 85, overview: overview({ statuses: statuses(85) }) })) {
    vi.mocked(api.getSessions).mockResolvedValue([p]);
    renderPage();
    fireEvent.click(await screen.findByRole('button', { name: `Actions for ${p.name}` }));
    fireEvent.click(screen.getByRole('menuitem', { name: 'Delete piano…' }));
    return await screen.findByRole('alertdialog');
  }

  it('states exactly what is deleted and does not delete until confirmed', async () => {
    const dialog = await openDelete();
    expect(within(dialog).getByText(/all 85 of its recordings and their sound files/)).toBeInTheDocument();
    expect(within(dialog).getByText(/measurements and all its curves/)).toBeInTheDocument();
    expect(within(dialog).getByText(/can’t be undone/)).toBeInTheDocument();
    expect(dialog).not.toHaveTextContent('tuning progress');
    expect(api.deleteSession).not.toHaveBeenCalled();
  });

  it('names the tuning progress that goes too, when there is any', async () => {
    const dialog = await openDelete(piano(1, { recorded_count: 85, overview: overview({ statuses: statuses(85), marks: [{ midi_note: 69, string: 'left' }] }) }));
    expect(await within(dialog).findByText(/tuning progress: 1 string marked as tuned/)).toBeInTheDocument();
  });

  it('puts focus on Cancel, and Escape cancels', async () => {
    await openDelete();
    await waitFor(() => expect(screen.getByRole('button', { name: 'Cancel' })).toHaveFocus());
    fireEvent.keyDown(document, { key: 'Escape' });
    await waitFor(() => expect(screen.queryByRole('alertdialog')).not.toBeInTheDocument());
    expect(api.deleteSession).not.toHaveBeenCalled();
  });

  it('deletes and removes the piano after confirming', async () => {
    vi.mocked(api.deleteSession).mockResolvedValue(undefined);
    const dialog = await openDelete();
    fireEvent.click(within(dialog).getByRole('button', { name: /^Delete piano and 85 recordings$/ }));
    await waitFor(() => expect(api.deleteSession).toHaveBeenCalledWith(1));
    await waitFor(() => expect(screen.getByRole('button', { name: 'New piano' })).toHaveFocus());
    await waitFor(() => expect(screen.queryByRole('link', { name: 'Piano 1' })).not.toBeInTheDocument());
  });
});

describe('unmark all strings', () => {
  const marks = [{ midi_note: 53, string: 'centre' as const }, { midi_note: 53, string: 'left' as const }];
  async function ask(extra: Partial<Session> = {}) {
    vi.mocked(api.getSessions).mockResolvedValue([piano(1, { ...extra, overview: overview({ marks }) })]);
    renderPage();
    await screen.findByText(/strings tuned/);
    fireEvent.click(screen.getByRole('button', { name: 'Actions for Piano 1' }));
    fireEvent.click(screen.getByRole('menuitem', { name: 'Unmark all strings…' }));
    return screen.findByRole('alertdialog', { name: 'Unmark all 2 strings?' });
  }
  const confirm = () => fireEvent.click(screen.getByRole('button', { name: 'Unmark 2 strings' }));

  it('does nothing when cancelled; a failure stays on screen, and trying again unmarks', async () => {
    let dialog = await ask();
    expect(dialog).toHaveTextContent('The recordings and curves stay. This can’t be undone.');
    fireEvent.click(within(dialog).getByRole('button', { name: 'Cancel' }));
    expect(screen.queryByRole('alertdialog')).toBeNull();
    expect(api.clearTuningProgress).not.toHaveBeenCalled();

    fireEvent.click(screen.getByRole('button', { name: 'Actions for Piano 1' }));
    fireEvent.click(screen.getByRole('menuitem', { name: 'Unmark all strings…' }));
    dialog = await screen.findByRole('alertdialog');
    vi.mocked(api.clearTuningProgress).mockRejectedValueOnce(new api.ApiError(500, 'down'));
    confirm();
    expect(await within(dialog).findByRole('alert')).toHaveTextContent('The strings are still marked. Try again.');
    vi.mocked(api.clearTuningProgress).mockResolvedValueOnce(undefined);
    confirm();
    await waitFor(() => expect(screen.queryByRole('alertdialog')).toBeNull());
    expect(api.clearTuningProgress).toHaveBeenLastCalledWith(1);
    // Nothing left to unmark.
    await waitFor(() => expect(screen.queryByText(/strings tuned/)).toBeNull());
    fireEvent.click(screen.getByRole('button', { name: 'Actions for Piano 1' }));
    expect(screen.queryByRole('menuitem', { name: 'Unmark all strings…' })).toBeNull();
  });

  it("on somebody else's piano only clears the screen, and says so", async () => {
    const dialog = await ask({ id: 1, mine: false, username: 'bert' });
    expect(dialog).toHaveTextContent('This isn’t saved');
    expect(dialog).not.toHaveTextContent('can’t be undone');
    confirm();
    await waitFor(() => expect(screen.queryByText(/strings tuned/)).toBeNull());
    expect(api.clearTuningProgress).not.toHaveBeenCalled();
  });
});

describe('piano form', () => {
  it('creates a piano and opens its Record step', async () => {
    vi.mocked(api.getSessions).mockResolvedValue([]);
    vi.mocked(api.createSession).mockResolvedValue(piano(9, { name: 'New one' }));
    renderPage();
    fireEvent.click(await screen.findByRole('button', { name: 'New piano' }));
    const dialog = await screen.findByRole('dialog', { name: 'New piano' });
    fireEvent.click(within(dialog).getByRole('button', { name: 'Create piano' }));
    expect(await within(dialog).findByText('Give the piano a name.')).toBeInTheDocument();
    expect(api.createSession).not.toHaveBeenCalled();
    fireEvent.change(within(dialog).getByLabelText('Name'), { target: { value: 'New one' } });
    fireEvent.click(within(dialog).getByRole('button', { name: 'Create piano' }));
    await waitFor(() => expect(screen.getByTestId('where')).toHaveTextContent('/pianos/9/record'));
    expect(api.createSession).toHaveBeenCalledWith({ name: 'New one', piano_make: null, piano_model: null, key_min: 21, key_max: 108, mic_notes: null, a4_hz: 440, private: false });
  });

  it('editing sends null for cleared fields and borders that fit the new keys, and says what those leave out', async () => {
    vi.mocked(api.getSessions).mockResolvedValue([piano(1, { piano_make: 'Yamaha', mic_notes: 'close', single_string_max: 28, double_string_max: 108 })]);
    vi.mocked(api.getAnalysisStatus).mockResolvedValue({ 60: 'done', 108: 'done' });
    vi.mocked(api.updateSession).mockResolvedValue(piano(1));
    renderPage();
    fireEvent.click(await screen.findByRole('button', { name: 'Actions for Piano 1' }));
    fireEvent.click(screen.getByRole('menuitem', { name: 'Edit piano' }));
    const dialog = await screen.findByRole('dialog', { name: 'Edit piano' });
    fireEvent.change(within(dialog).getByLabelText(/^Make/), { target: { value: '' } });
    fireEvent.change(within(dialog).getByLabelText(/^Microphone notes/), { target: { value: '' } });
    fireEvent.change(within(dialog).getByLabelText('Keys'), { target: { value: '1' } });
    expect(await within(dialog).findByText('1 recording is outside these keys. It’s kept.')).toBeInTheDocument();
    fireEvent.click(within(dialog).getByRole('button', { name: 'Save' }));
    await waitFor(() => expect(api.updateSession).toHaveBeenCalled());
    expect(api.updateSession).toHaveBeenCalledWith(1, { name: 'Piano 1', piano_make: null, piano_model: null, key_min: 21, key_max: 105, mic_notes: null, a4_hz: 440, single_string_max: 28, double_string_max: 105, private: false });
  });
});
