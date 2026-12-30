import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen, fireEvent, act, within, waitFor } from '@testing-library/react';
import { MemoryRouter, useLocation } from 'react-router';
import { parseSettings, useSettings, DEFAULT_SETTINGS } from '../../stores/settings';
import { useSessionStore } from '../../stores/session';
import { midiToEtFreq } from '../../utils/midi';
import { session, tuningRun } from '../../test/factories';
import type { AnalysisResult, TuningRun } from '../../types';
import TuningPanel from './TuningPanel';
import { FOLLOW_MS } from './useGuideOptions';
import AppHeader from '../../components/AppHeader';
import { useHelp } from '../../shared/useHelp';

vi.mock('../../api/client', async (orig) => ({
  ...(await orig<typeof import('../../api/client')>()),
  getAnalysisStatus: vi.fn(async () => ({})),
  updateSession: vi.fn(async (_id: number, change: object) => ({ ...useSessionStore.getState().currentSession, ...change })),
}));

const live = vi.hoisted(() => ({ f0: null as number | null, confidence: 0.92, partial: null as number | null, fit: false }));
vi.mock('../../audio/usePitchDetector', () => ({
  usePitchDetector: () => ({ f0: live.f0, confidence: live.confidence, timestamp: performance.now(), isCalibrating: false }),
}));
vi.mock('../../audio/enginePitch/useEnginePitch', async (orig) => ({
  ...(await orig<typeof import('../../audio/enginePitch/useEnginePitch')>()),
  // Like the real hook: nothing while it is not running.
  useEnginePitch: (_e: unknown, _m: unknown, running: boolean) => (!running || (live.partial === null && !live.fit)
    ? null : { nPartials: 12, f0Estimated: false, f0SigmaCents: null }),
  centsFromTarget: (fit: unknown) => (fit ? live.partial : null),
}));
vi.mock('../../audio/useAnalyserNode', () => ({ useAnalyserNode: () => null }));
vi.mock('../../audio/useRecordingPlayback', () => ({ useRecordingPlayback: () => ({ isPlaying: false, playbackEngine: null }) }));

const run = (id: number, algorithm: string, devs: Record<string, number>): TuningRun =>
  tuningRun({ id, algorithm, created_at: `2026-01-0${id}T10:00:00`, deviations_json: devs });
const fit = run(1, 'modelled_b', { '59': 3, '60': 3.7 });
const noop = async () => {};

const panel = (running = false) => (
  <MemoryRouter><TuningPanel engine={running ? ({} as never) : null} isRunning={running} start={noop} stop={() => {}} error={null} /></MemoryRouter>
);
const show = (running = false) => render(panel(running));
const select = () => screen.getByRole('combobox', { name: /Tune to/ }) as HTMLSelectElement;
const headline = () => within(screen.getByRole('region', { name: 'The string being tuned' })).getByRole('status').textContent;
const number = () => screen.queryByLabelText('Live error in cents');

beforeEach(() => {
  useSettings.setState({ ...DEFAULT_SETTINGS });
  HTMLCanvasElement.prototype.getContext = vi.fn(() => null) as never;
  Object.assign(live, { f0: null, confidence: 0.92, partial: null, fit: false });
  const ar = { f0_hz: 261.6, B: 0.0004, partials_hz: [261.6, 523.3, 785], cents_deviation: 3.7 } as unknown as AnalysisResult;
  useSessionStore.setState({
    currentSession: session({ name: 'P', single_string_max: 28, double_string_max: 44 }), selectedMidi: 60, tuningMarksState: 'ready', analysisResults: { 60: ar },
    tuningRuns: [fit], tuningRunsLoaded: true, failure: null,
  });
});

describe('Tune: what to tune to', () => {
  it('offers the recommended method first, then the others, and never a reference-only one', () => {
    useSessionStore.setState({ tuningRuns: [run(1, 'railsback_nmf', { '60': 1 }), run(2, 'railsback_pfd', { '60': 2 }), run(3, 'modelled_b', { '60': 3.7 })] });
    show();
    expect(screen.getAllByRole('option').map((o) => o.getAttribute('value'))).toEqual(['modelled_b', 'railsback_reference', 'equal_temperament', 'railsback_pfd']);
    expect(screen.getByText('+3.7 ¢ · 262.2 Hz')).toBeInTheDocument();
  });

  it('says so when the method has no value for the note, and never falls back silently', () => {
    useSessionStore.setState({ tuningRuns: [run(1, 'modelled_b', { '59': 3 })] });
    show();
    expect(headline()).toBe('No target');
    expect(screen.queryByText(/¢ · .* Hz$/)).toBeNull();
    fireEvent.click(screen.getByRole('button', { name: 'Use equal temperament' }));
    expect(screen.getByText(/0\.0 ¢ · 261\.6 Hz$/)).toBeInTheDocument();
  });

  it('while the curves load claims nothing; after a failed load says so and uses equal temperament', () => {
    useSessionStore.setState({ tuningRunsLoaded: false, tuningRuns: [] });
    show();
    expect(select().value).toBe('');
    expect(screen.queryByText(/No analysis yet/)).toBeNull();
    act(() => useSessionStore.setState({ failure: { message: 'x' } as never }));
    expect(screen.getByRole('alert')).toHaveTextContent('The curves couldn’t be loaded');
    expect(select().value).toBe('equal_temperament');
    expect(screen.getByRole('button', { name: 'Load curves again' })).toBeInTheDocument();
  });
});

describe('Tune: the reading', () => {
  it('another note: names it, shows no number or direction, and offers a switch that leaves no reading behind', async () => {
    live.f0 = midiToEtFreq(59);
    live.partial = -7;
    show(true);
    await waitFor(() => expect(headline()).toBe('Hearing B3, not C4'));
    expect(number()).toBeNull();
    fireEvent.click(screen.getByRole('button', { name: 'Switch to B3' }));
    expect(useSessionStore.getState().selectedMidi).toBe(59);
  });

  it('no reading survives a change of string, even while the same note keeps ringing', () => {
    Object.assign(live, { f0: midiToEtFreq(60), partial: -6 });
    show(true);
    expect(number()).not.toBeNull();
    fireEvent.keyDown(document.body, { key: 'n' });
    expect(screen.getByRole('heading', { name: 'Left string' })).toBeInTheDocument();
    expect(number()).toBeNull();
    expect(headline()).not.toMatch(/RAISE|LOWER|IN TUNE/);
  });

  it.each([
    ['no note sounding, the engine still holding its last fit', { f0: null, fit: true }],
    ['a signal too weak to trust', { f0: midiToEtFreq(60), confidence: 0.2, partial: -65.4 }],
  ])('%s: the engine-fit readings are dashes', (_, heard) => {
    Object.assign(live, heard);
    useSettings.setState({ instrument: 'peak' });
    show(true);
    for (const label of ['Measured from partials', 'Partials used']) expect(screen.getByText(label).nextElementSibling).toHaveTextContent('—');
  });
});

describe('Tune: instruments', () => {
  const tab = (name: string) => screen.getByRole('tab', { name });

  it('opens the first one, then the one chosen by pointer or arrow key, and remembers it', () => {
    const { unmount } = show();
    expect(screen.getAllByRole('tab').map((t) => t.getAttribute('aria-label'))).toEqual(['Peak meter', 'Spectrum', 'Partials 1 to 8', 'Unison beats', 'Interval beats']);
    expect(tab('Peak meter')).toHaveAttribute('aria-selected', 'true');
    fireEvent.click(tab('Interval beats'));
    expect(within(screen.getByRole('tabpanel', { name: 'Interval beats' })).getAllByRole('row')).toHaveLength(6);
    // Both notes at their targets: that this one was recorded far too low makes no difference.
    const octave = () => screen.getByRole('row', { name: /^Octave/ }).textContent;
    act(() => useSessionStore.setState({ tuningRuns: [run(1, 'modelled_b', { '60': 3.7, '72': 5.7 })] }));
    expect(octave()).toContain('C50.29');
    act(() => useSessionStore.setState({ analysisResults: { 60: { f0_hz: 255, B: 0.0004, partials_hz: [255, 510.4, 766] } as unknown as AnalysisResult } }));
    expect(octave()).toContain('C50.29');
    fireEvent.keyDown(tab('Interval beats'), { key: 'ArrowRight' });
    fireEvent.keyDown(tab('Peak meter'), { key: 'ArrowRight' });
    expect(tab('Spectrum')).toHaveFocus();
    unmount();
    show();
    expect(screen.getByRole('tabpanel', { name: 'Spectrum' })).toBeInTheDocument();
  });

  it('on a phone: one in the place of the pointer, chosen from a list and kept apart from the desktop\'s', () => {
    vi.stubGlobal('matchMedia', (media: string) => ({ matches: media.includes('599px'), addEventListener: () => {}, removeEventListener: () => {} }));
    const stored = () => parseSettings(localStorage.getItem('pianotuner.settings'));
    const choose = (from: string, to: string) => {
      fireEvent.click(screen.getByRole('button', { name: `Meter: ${from}` }));
      expect(screen.getByRole('menuitemradio', { name: from })).toHaveAttribute('aria-checked', 'true');
      fireEvent.click(screen.getByRole('menuitemradio', { name: to }));
    };
    try {
      show();
      choose('Pointer', 'Spectrum');
      expect(screen.queryByRole('menu')).toBeNull();
      expect(screen.getByRole('group', { name: 'Spectrum' })).toBeInTheDocument();
      expect(screen.queryByRole('img', { name: /^Tuning meter/ })).toBeNull();
      expect(stored()).toMatchObject({ phoneInstrument: 'spectrum', instrument: 'peak', meterStyle: 'scope' });
      choose('Spectrum', 'Strobe');
      expect(screen.getByRole('img', { name: /^Strobe/ })).toBeInTheDocument();
      expect(stored()).toMatchObject({ phoneInstrument: null, meterStyle: 'strobe' });
    } finally { vi.unstubAllGlobals(); }
  });
});

const Help = () => {
  const { close } = useHelp();
  return <><p data-testid="search">{useLocation().search}</p><button type="button" onClick={close}>Close help</button></>;
};

it('the options of the guide wait while Help is open, also when it was opened from the header; its tab is in the URL', () => {
  vi.useFakeTimers();
  try {
    useSettings.setState({ tuneFollowKey: true });
    Object.assign(live, { f0: midiToEtFreq(59), partial: -7 });
    render(
      <MemoryRouter initialEntries={['/pianos/1/tune?note=60']}>
        <AppHeader /><Help />
        <TuningPanel engine={{} as never} isRunning start={noop} stop={() => {}} error={null} />
      </MemoryRouter>,
    );
    fireEvent.click(screen.getByRole('button', { name: 'Help' }));
    expect(screen.getByTestId('search').textContent).toMatch(/note=60.*help=guide/);
    act(() => { vi.advanceTimersByTime(FOLLOW_MS * 3); });
    expect(headline()).toBe('Hearing B3, not C4');
    expect(useSessionStore.getState().selectedMidi).toBe(60);
    fireEvent.click(screen.getByRole('button', { name: 'Close help' }));
    expect(screen.getByTestId('search').textContent).not.toContain('help');
    act(() => { vi.advanceTimersByTime(FOLLOW_MS); });
    expect(useSessionStore.getState().selectedMidi).toBe(59);
  } finally { vi.useRealTimers(); }
});
