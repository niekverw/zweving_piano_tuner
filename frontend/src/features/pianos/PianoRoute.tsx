import React, { useCallback, useEffect, useRef } from 'react';
import { Link, Outlet, useLocation, useParams, useSearchParams } from 'react-router';
import { useSessionStore, hasActiveWork } from '../../stores/session';
import PianoKeyboard, { BESIDE_KEYS, KeyLegend, TuningLegend, tuningState, type TuningCounts } from '../../components/PianoKeyboard';
import { Block, Loading } from '../../components/Block';
import { useRecordingPlayback } from '../../audio/useRecordingPlayback';
import { useSettings } from '../../stores/settings';
import PlayNoteButton from './PlayNoteButton';
import { estimatedNotes, notMeasuredNotes, noteState, type NoteState } from '../../components/noteState';
import KeysSheet from '../../components/KeysSheet';
import { usePhone } from '../../shared/usePhone';
import { usePhoneSheet } from '../../stores/phoneSheet';
import TextButton from '../../components/TextButton';
import { useAccount } from '../../stores/account';
import { useInputStore } from '../../stores/input';
import { midiToNoteName } from '../../utils/midi';
import { useFirstKeys } from '../../shared/useFirstKeys';
import { progressFromStatuses } from '../../shared/pianoProgress';
import { markedStrings, noteProgress, pianoSteps } from '../../shared/tuningProgress';

const POLL_MS = 2000;

/** The note in the URL, or null when it is missing or not a whole number. */
function parseNote(raw: string | null): number | null {
  if (raw === null || !/^\d{1,3}$/.test(raw)) return null;
  return Number(raw);
}

/** A state in place of the whole step. */
const Page: React.FC<{ children: React.ReactNode }> = ({ children }) => <div className="px-(--size-gutter) py-8 max-w-2xl">{children}</div>;

/** Said on every page of a piano that is not the person's own. */
const TryingOut: React.FC = () => {
  const signedOut = useAccount((s) => s.username === null);
  const askToSignIn = useAccount((s) => s.askToSignIn);
  return (
    <p className="flex items-center gap-x-3 text-sm">
      <span className="font-semibold">Trying out: nothing is saved</span>
      {signedOut && <TextButton onClick={() => askToSignIn()}>Sign in</TextButton>}
    </p>
  );
};

/**
 * Everything shared by the three steps of one piano: loading it from the URL, the keyboard, the
 * note in the URL, and polling that runs only while something is being analysed.
 */
const PianoRoute: React.FC = () => {
  const { id: idParam } = useParams();
  const id = idParam !== undefined && /^\d+$/.test(idParam) ? Number(idParam) : null;
  const location = useLocation();
  const [params, setParams] = useSearchParams();

  const signedOut = useAccount((s) => s.username === null);
  const piano = useSessionStore((s) => s.currentSession);
  const status = useSessionStore((s) => s.pianoStatus);
  const openPiano = useSessionStore((s) => s.openPiano);
  const refreshPiano = useSessionStore((s) => s.refreshPiano);
  const pollWork = useSessionStore((s) => s.pollWork);
  const reloadPiano = useSessionStore((s) => s.reloadPiano);
  const keyStatuses = useSessionStore((s) => s.keyStatuses);
  const analysisResults = useSessionStore((s) => s.analysisResults);
  const resultsLoaded = useSessionStore((s) => s.analysisResultsLoaded);
  const tuningRuns = useSessionStore((s) => s.tuningRuns);
  const selectedMidi = useSessionStore((s) => s.selectedMidi);
  const marks = useSessionStore((s) => s.tuningMarks);
  const marksState = useSessionStore((s) => s.tuningMarksState);
  const setSelectedMidi = useSessionStore((s) => s.setSelectedMidi);
  const playOnKeyPress = useSettings((s) => s.playOnKeyPress);
  const recording = useInputStore((s) => s.recording);
  const { play, stop } = useRecordingPlayback();
  const phone = usePhone();
  const sheet = usePhoneSheet((s) => s.open);
  const closeSheet = usePhoneSheet((s) => s.close);

  const { first } = useFirstKeys();

  const ready = status === 'ready' && piano !== null && piano.id === id;

  // The URL names the piano: load it whenever the id changes.
  useEffect(() => {
    if (id !== null) void openPiano(id);
  }, [id, openPiano]);

  // Another device may have chosen another curve: look again on every page of the piano, and on coming back to the window.
  const opened = useRef(location.pathname);
  useEffect(() => {
    if (opened.current === location.pathname) return;
    opened.current = location.pathname;
    void reloadPiano();
    void refreshPiano();
  }, [location.pathname, reloadPiano, refreshPiano]);
  useEffect(() => {
    const onVisible = () => {
      if (document.visibilityState !== 'visible') return;
      void reloadPiano();
      void refreshPiano();
    };
    document.addEventListener('visibilitychange', onVisible);
    return () => document.removeEventListener('visibilitychange', onVisible);
  }, [reloadPiano, refreshPiano]);

  // A recording of this piano does not play on over another page, or when the piano is gone.
  useEffect(() => stop, [id, status, stop]);

  // The note: URL -> store when the URL changed, store -> URL when the store changed.
  const urlNote = parseNote(params.get('note'));
  const prev = useRef<{ url: number | null | undefined; sel: number | null | undefined }>({ url: undefined, sel: undefined });
  useEffect(() => {
    if (!ready || !piano) return;
    const inRange = (n: number | null): n is number => n !== null && n >= piano.key_min && n <= piano.key_max;
    const urlChanged = urlNote !== prev.current.url;
    const selChanged = selectedMidi !== prev.current.sel;
    prev.current = { url: urlNote, sel: selectedMidi };
    if (urlChanged && inRange(urlNote)) {
      if (selectedMidi !== urlNote) setSelectedMidi(urlNote);
      return;
    }
    if ((selChanged || urlChanged) && selectedMidi !== null && selectedMidi !== urlNote) {
      setParams((p) => { const n = new URLSearchParams(p); n.set('note', String(selectedMidi)); return n; }, { replace: true });
    }
  }, [ready, piano, urlNote, selectedMidi, setSelectedMidi, setParams]);

  // Poll only while an analysis or a method run is going, and load everything once more when it ends.
  const busy = ready && hasActiveWork(keyStatuses, tuningRuns);
  useEffect(() => {
    if (!busy) return;
    const timer = setInterval(() => { void pollWork(); }, POLL_MS);
    return () => { clearInterval(timer); void refreshPiano(); };
  }, [busy, pollWork, refreshPiano]);

  const onKeyClick = useCallback((midi: number) => {
    setSelectedMidi(midi);
    if (playOnKeyPress) void play(midi);
    else stop();
  }, [playOnKeyPress, setSelectedMidi, play, stop]);

  useEffect(() => {
    document.title = piano && ready ? `${piano.name} · Zweving` : 'Zweving';
  }, [piano, ready]);

  if (id === null || status === 'notfound') {
    return (
      <Page>
        <Block title="This piano doesn’t exist" heading="h1" actions={<Link to="/" className="btn btn-primary">All pianos</Link>}>
          It may have been deleted, or the link is wrong.
          {signedOut && ' If it’s your own private piano, sign in to see it.'}
        </Block>
      </Page>
    );
  }
  if (status === 'failed') {
    return (
      <Page>
        <Block
          title="This piano couldn’t be loaded"
          failed
          heading="h1"
          actions={(
            <>
              <button type="button" className="btn btn-primary" onClick={() => void openPiano(id)}>Try again</button>
              <Link to="/" className="btn">All pianos</Link>
            </>
          )}
        >
          Check your connection, then try again.
        </Block>
      </Page>
    );
  }
  if (!ready || !piano) return <Page><Loading label="Loading piano…" /></Page>;

  const notMeasured = notMeasuredNotes(keyStatuses, analysisResults);
  const estimated = estimatedNotes(analysisResults);
  const states = Object.entries(keyStatuses).map(([note, status]) => noteState({ status, notMeasured: notMeasured.has(Number(note)), estimated: estimated.has(Number(note)) }));
  const count = (state: NoteState) => states.filter((s) => s === state).length;
  // The same counting as the Pianos cards and the header's Record status.
  const progress = progressFromStatuses(piano, keyStatuses, analysisResults, resultsLoaded);
  const counts: Partial<Record<NoteState, number>> = {
    passed: progress.passed, notRecorded: Math.max(0, progress.total - progress.recorded),
    analysing: count('analysing'),
    ...(progress.approximate ? {} : { doubtful: progress.doubtful, notMeasured: progress.notMeasured }),
  };
  const anyEstimated = count('estimated') > 0;
  const step = location.pathname.endsWith('/analysis') ? 'Analyze' : location.pathname.endsWith('/tune') ? 'Tune' : 'Record';

  // Until the marks are there, the keys claim nothing about tuning.
  const strings = step === 'Tune' && marksState === 'ready' ? noteProgress(pianoSteps(piano).steps, markedStrings(marks)) : null;
  let tuning: TuningCounts | null = null;
  if (strings) {
    const all = Object.values(strings);
    const notes = (state: ReturnType<typeof tuningState>) => all.filter((n) => tuningState(n) === state).length;
    tuning = {
      notStarted: notes('notStarted'), partly: notes('partly'), tuned: notes('tuned'),
    };
  }

  const keys = {
    keyMin: piano.key_min, keyMax: piano.key_max, keyStatuses, notMeasuredNotes: notMeasured, estimatedNotes: estimated,
    marked: step === 'Record' && first ? new Set(first.left) : undefined,
    recordingMidi: recording ? selectedMidi : null, selectedMidi, progress: strings ?? undefined, onKeyClick,
  };
  const legend = tuning ? <TuningLegend counts={tuning} /> : <KeyLegend counts={counts} first={keys.marked?.size} recording={recording && selectedMidi !== null} estimated={anyEstimated} />;

  return (
    <>
      {/* On a phone Tune and Record are one screen: the keyboard is behind the note. */}
      {phone && step !== 'Analyze' ? sheet === 'keys' && (
        <KeysSheet {...keys} onClose={closeSheet}>
          {legend}
          <div className="flex items-center gap-3"><PlayNoteButton /><span className="text-sm">Play the recording of this note</span></div>
        </KeysSheet>
      ) : (
      <div className="px-(--size-gutter) pb-2">
        <div className="flex items-start gap-2">
          <div className="min-w-0 flex-1"><PianoKeyboard {...keys} /></div>
          <PlayNoteButton style={BESIDE_KEYS} />
        </div>
        <p className="sr-only md:hidden" aria-live="polite">{selectedMidi !== null ? `Selected ${midiToNoteName(selectedMidi)}` : 'No note selected'}</p>
        {/* What comes and goes in the legend moves nothing at the right. */}
        {!phone && (
          <div className="flex flex-wrap items-center justify-end gap-x-4 min-h-6">
            <div className="hidden md:block min-w-0 mr-auto">{legend}</div>
            {!piano.mine && <TryingOut />}
          </div>
        )}
      </div>
      )}
      {/* Each step lays out its own page: its field runs from edge to edge. */}
      <main className="flex flex-1 min-h-0 flex-col">
        <h1 className="sr-only">{step}: {piano.name}</h1>
        <Outlet />
      </main>
    </>
  );
};

export default PianoRoute;
