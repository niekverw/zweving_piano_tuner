import { create } from 'zustand';
import type { Session, SessionCreate, SessionUpdate, KeyStatus, AnalysisResult, TryResult, TuningRun, NoteMap, StringTuning, StringTuningUpdate } from '../types';
import { resultsByNote } from '../utils/resultsByNote';
import { runProfile } from '../methods/runs';
import { keepTake, trialOf, withTried } from './trial';
import * as api from '../api/client';
import { describeFailure, plainFailure, type Failure } from '../api/failure';

type LoadStatus = 'idle' | 'loading' | 'ready' | 'failed';
type PianoStatus = 'loading' | 'ready' | 'notfound' | 'failed';

const isActive = (r: TuningRun) => r.status === 'pending' || r.status === 'running';

/** The runs with this one added. It replaces the one of the same method and profile, except a finished one: that stays drawn until this one is done. */
function withRun(runs: TuningRun[], run: TuningRun): TuningRun[] {
  const same = (r: TuningRun) => r.algorithm === run.algorithm && runProfile(r) === runProfile(run);
  return [...runs.filter((r) => r.id !== run.id && !(same(r) && (r.status !== 'done' || run.status === 'done'))), run];
}

const isMissing = (e: unknown): boolean => e instanceof api.ApiError && e.status === 404;
const goneIsNull = (e: unknown): null => {
  if (isMissing(e)) return null;
  throw e;
};

/** A mark as the server fills it in where nothing was sent. */
const EMPTY_MARK = { target_cents: null, target_method: null, target_profile: null, one_estimate: null };

/** True while something on the server is still changing: an analysis or a method run. */
export function hasActiveWork(keyStatuses: NoteMap<KeyStatus>, runs: TuningRun[]): boolean {
  return (
    Object.values(keyStatuses).some((s) => s === 'analyzing') ||
    runs.some(isActive)
  );
}

type TuningChoice = Pick<SessionUpdate, 'tune_to' | 'stretch'>;

interface SessionStore {
  sessions: Session[];
  /** State of the pianos list: drives the loading, failed and empty screens. */
  sessionsStatus: LoadStatus;
  /** State of the piano named in the URL. */
  pianoStatus: PianoStatus;
  currentSession: Session | null;
  keyStatuses: NoteMap<KeyStatus>;
  analysisResults: NoteMap<AnalysisResult>;
  /** True once this piano's pitches have loaded: until then red and grey keys cannot be told apart. */
  analysisResultsLoaded: boolean;
  tuningRuns: TuningRun[];           // the latest run per method and profile (the server returns that, in no promised order), plus the last finished one while a newer run is busy or failed
  selectedMidi: number | null;
  /** True while the selected note is the one a piano opens with, not one the person or the guide chose. */
  noteIsDefault: boolean;
  /** Notes that were tried and have no stored recording. */
  triedOnly: number[];
  /** A take of somebody else's piano was measured: shown until the page is reloaded, stored nowhere. */
  takeTried: (pianoId: number, sound: Blob, tried: TryResult) => void;
  /** The strings per note as tried on somebody else's piano. */
  tryLayout: (piano: Session, layout: Pick<SessionUpdate, 'single_string_max' | 'double_string_max'>) => void;
  /** What was just chosen for tuning and is still on its way to the server: it goes before what the piano says (`chosen`). */
  choosing: TuningChoice;
  /**
   * Chooses the curve or the stretch that Tune follows on the open piano. Shown at once and saved with the piano; on a
   * failure what the server has comes back, with a message. On somebody else's piano it is kept here only.
   */
  chooseTuning: (choice: TuningChoice) => Promise<void>;
  /** Somebody signed in or out: which pianos are theirs has changed. Signing out takes the private ones off the screen at once. */
  accountChanged: (signedIn: boolean) => Promise<void>;
  /** The strings marked as tuned. `failed`: they could not be loaded, so nothing is claimed about progress. */
  tuningMarks: StringTuning[];
  tuningMarksState: 'loading' | 'ready' | 'failed';
  loadTuningMarks: () => Promise<void>;
  /** Save and remove marks of the open piano: true once the server has done it, or at once on somebody else's piano, where they are kept here only. A failure is for the caller to say. */
  saveMark: (midi: number, string: StringTuning['string'], mark: StringTuningUpdate) => Promise<boolean>;
  removeMark: (midi: number, string: StringTuning['string']) => Promise<boolean>;
  /** The same for all marks of a piano, open or not. */
  clearMarks: (piano: Session) => Promise<boolean>;
  /** True once the runs of the open piano arrived: until then "no curve yet" cannot be claimed. */
  tuningRunsLoaded: boolean;
  /** updated_at of each note's recording: changes with every new take, used to version WAV URLs. */
  recordingVersions: NoteMap<string>;
  /**
   * A new take of this note of the open piano is on the server: what is on screen about the take it replaces goes, and
   * so do the answers to loads asked for before now.
   */
  recordingSaved: (midi: number, version: string) => void;
  duplicateNotes: number[];          // MIDI notes that have more than one recording
  isPlaying: boolean;
  setIsPlaying: (playing: boolean) => void;

  /** Last failure as a raw message (kept for tests and logs). The screen shows `failure`. */
  error: string | null;
  /** A failure that is shown whichever piano is open. */
  setError: (message: string | null) => void;
  /** A failure about one piano: shown only while that piano is open, and taken down when it is left. */
  reportPianoError: (pianoId: number, message: string) => void;
  /** Last failure as the person sees it, with a Try again when trying again makes sense. */
  failure: Failure | null;
  dismissFailure: () => void;

  /** Saves a piano's data as a file. Fetched rather than linked to: a refused link would show nothing. */
  downloadPiano: (piano: Session) => Promise<void>;

  loadSessions: () => Promise<void>;
  /** Open the piano named in the URL: fetch it, reset per-piano state, and load its data. */
  openPiano: (id: number) => Promise<void>;
  /** Reload the data that can change while the piano is open. */
  refreshPiano: () => Promise<void>;
  /** What can change by itself while the server works: the statuses, and the curves only while one is being calculated. */
  pollWork: () => Promise<void>;
  /** Reload the open piano itself: a refusal can mean that it is not this person's. */
  reloadPiano: () => Promise<void>;
  /**
   * The new piano, or null on failure (with `error` set). It becomes the open one unless another piano was opened while
   * the server was working.
   */
  createSession: (data: SessionCreate) => Promise<Session | null>;
  /** The other mutating actions resolve to true on success, false (with `error` set) on failure. */
  deleteSession: (id: number) => Promise<boolean>;
  updateSession: (id: number, data: SessionUpdate) => Promise<boolean>;
  setCurrentSession: (session: Session) => void;
  setSelectedMidi: (midi: number | null) => void;
  /** The note in hand was chosen for recording: Tune opens where its own order starts. */
  leaveNoteToGuide: () => void;
  /** The pianos (ids) where somebody chose to record all keys instead of the marked ones. Kept until the page is reloaded. */
  recordAllKeys: number[];
  setRecordAllKeys: (pianoId: number, all: boolean) => void;
  pollAnalysisStatus: () => Promise<void>;
  loadAnalysisResults: () => Promise<void>;
  loadTuningRuns: () => Promise<void>;
  /** Start a method for the open piano, or for `pianoId`; a run of a piano that is not open is left off the screen. */
  startTuningRun: (algorithm: string, profile?: string, pianoId?: number) => Promise<boolean>;
  /** Not null while `analyse` is going on for the open piano. */
  analysing: symbol | null;
  /**
   * Measure out-of-date notes again, then start the methods one at a time, as a single retry does. Stops when the piano
   * is left or its recordings are cleared.
   */
  analyse: (methods: { algorithm: string; profile?: string }[]) => Promise<void>;
  /** Progress of `remeasureOutOfDate`, or null when it is not going on. */
  remeasuring: { done: number; total: number } | null;
  /**
   * Measure again every note whose stored measurement is out of date, and wait for the results: curves are computed from
   * the stored measurements. True when all are done (or none was out of date); false on a failure or when another piano was opened.
   */
  remeasureOutOfDate: () => Promise<boolean>;
  /** Deletes every recording of a piano, open or not, with what was measured and calculated from them. */
  resetRecordings: (pianoId: number) => Promise<boolean>;
}

/**
 * Everything that belongs to the open piano, as it is before anything is loaded. Clearing `remeasuring` and `analysing`
 * also tells a running `remeasureOutOfDate` or `analyse` that its piano is gone.
 */
const emptyPianoData = () => ({
  keyStatuses: {},
  analysisResults: {}, analysisResultsLoaded: false,
  tuningRuns: [], tuningRunsLoaded: false,
  tuningMarks: [], tuningMarksState: 'loading' as 'loading' | 'ready' | 'failed',
  recordingVersions: {},
  triedOnly: [],
  duplicateNotes: [],
  choosing: {},
  remeasuring: null,
  analysing: null,
}) satisfies Partial<SessionStore>;

async function saveFile(file: File) {
  // From an iPhone's home screen a download link can replace the app with a file view that has no way back
  // (https://bugs.webkit.org/show_bug.cgi?id=236943), so the file goes to the share sheet there.
  if ((navigator as Navigator & { standalone?: boolean }).standalone && navigator.canShare?.({ files: [file] })) {
    // AbortError: the sheet was closed without choosing.
    await navigator.share({ files: [file] }).catch((e: Error) => { if (e.name !== 'AbortError') throw e; });
    return;
  }
  const link = document.createElement('a');
  link.href = URL.createObjectURL(file);
  link.download = file.name;
  link.click();
  // Not at once: some browsers read it after the click.
  setTimeout(() => URL.revokeObjectURL(link.href), 60_000);
}

/** How often the progress of measuring notes again is read. */
const REMEASURE_POLL_MS = 2000;

/**
 * What the failure on screen is about: null for one that is not tied to the open piano, 'piano' for one that is, and
 * 'poll' for a failed background load of it, which the next successful load takes down.
 */
type ErrorSource = 'poll' | 'piano' | null;
type Loader = 'piano' | 'status' | 'results' | 'runs' | 'marks';

/** The choice for tuning that is kept with the open piano; null when nothing was ever chosen. */
export const chosen = (what: keyof TuningChoice) => (s: SessionStore): string | null => s.choosing[what] ?? s.currentSession?.[what] ?? null;

export const useSessionStore = create<SessionStore>((set, get) => {
  let errorSource: ErrorSource = null;
  /** Goes up every time the open piano's data is thrown away. A reply asked for before that is about something gone. */
  let generation = 0;
  /** Numbers the requests of the background loaders, in the order they were made. */
  let requests = 0;
  /** Per loader, the newest request whose answer is on screen: an older answer must not replace it. */
  const shown: Record<Loader, number> = { piano: 0, status: 0, results: 0, runs: 0, marks: 0 };
  /** Loaders whose newest answer failed or was dropped, so that what is on screen may be behind: `pollWork` asks again. */
  const behind = new Set<Loader>();
  let openSeq = 0;
  let listSeq = 0;
  /** The piano asked for last: it may be there for who signs in. */
  let wanted: number | null = null;
  /** It was said that the session has ended: once, until somebody signs in or out. */
  let endedSaid = false;
  /** Choices go to the server one after the other, so that the last one made is the one that stays. */
  let sending: Promise<void> = Promise.resolve();
  let unsent = 0;

  /** Throw away everything about the open piano: its data, its failures and the replies still on their way. */
  const forgetPiano = () => {
    generation++;
    behind.clear();
    if (errorSource === null) return emptyPianoData();
    errorSource = null;
    return { ...emptyPianoData(), error: null, failure: null };
  };

  const fail = (e: unknown, source: ErrorSource, what: string, retry: (() => void) | null = null) => {
    errorSource = source;
    set({ error: api.errorMessage(e), failure: describeFailure(e, what, retry) });
  };
  const pollOk = () => {
    if (errorSource === 'poll') {
      errorSource = null;
      set({ error: null, failure: null });
    }
  };
  const closePiano = () => set({ currentSession: null, ...forgetPiano(), selectedMidi: null, pianoStatus: 'notfound' });
  /**
   * For a piano the server says is not there. True when it is a private one of somebody who is not signed in any more:
   * signing in is asked for, and what is on screen stays. True too when the server cannot say.
   */
  const isSignedOutOf = async (piano: Session | null | undefined): Promise<boolean> => {
    if (!piano?.mine || !piano.private) return false;
    const me = await api.getMe().catch(() => null);
    if (me?.username === null && !endedSaid) {
      endedSaid = true;
      api.sessionEnded();
    }
    return !me?.username;
  };
  /** The open piano was deleted, or is private and not this person's: nothing of it stays. */
  const pianoGone = async () => {
    const asked = generation;
    if (!await isSignedOutOf(get().currentSession) && generation === asked) closePiano();
  };
  /** Run an action; on failure set `error` and return false. */
  const attempt = async (fn: () => Promise<void>, what: string, retry?: () => void): Promise<boolean> => {
    try {
      await fn();
      return true;
    } catch (e) {
      fail(e, null, what, retry ?? null);
      return false;
    }
  };
  /** Like `attempt`, for an action on one piano: its failure is dropped once that piano's data was thrown away. */
  const attemptOnPiano = async (pianoId: number, fn: (isCurrent: () => boolean) => Promise<void>, what: string, retry?: () => void): Promise<boolean> => {
    const asked = generation;
    const isCurrent = () => generation === asked && get().currentSession?.id === pianoId;
    try {
      await fn(isCurrent);
      return true;
    } catch (e) {
      if (isCurrent()) fail(e, 'piano', what, retry ?? null);
      if (api.isRefused(e) || isMissing(e)) void get().reloadPiano();
      return false;
    }
  };
  /**
   * Background loaders. An answer, good or bad, is dropped when the piano's data was thrown away since the request, or
   * when a later request of the same loader is already on screen. `accept` says whether to use it.
   */
  const poll = async (loader: Loader, fn: (sessionId: number, accept: () => boolean) => Promise<void>) => {
    const sessionId = get().currentSession?.id;
    if (sessionId === undefined) return;
    const asked = generation;
    const request = ++requests;
    const isFresh = () => generation === asked && request >= shown[loader];
    let used = false;
    try {
      await fn(sessionId, () => {
        if (!isFresh()) return false;
        shown[loader] = request;
        behind.delete(loader);
        return used = true;
      });
      if (isFresh()) pollOk();
    } catch (e) {
      if (isFresh() && isMissing(e)) void pianoGone();
      else if (isFresh()) fail(e, 'poll', 'Lost contact with the server.', () => { void get().reloadPiano(); void get().refreshPiano(); });
    }
    if (!used && generation === asked) behind.add(loader);
  };

  /** A change of the marks: shown only if its piano is still open, and older lists on their way are dropped. */
  const changeMarks = async (send: (sessionId: number, store: boolean) => Promise<(marks: StringTuning[]) => StringTuning[]>): Promise<boolean> => {
    const piano = get().currentSession;
    if (!piano) return false;
    const trial = trialOf(piano);
    const asked = generation;
    try {
      const change = await send(piano.id, trial === null);
      if (generation === asked) {
        shown.marks = ++requests;
        set((state) => ({ tuningMarks: change(state.tuningMarks) }));
        if (trial) trial.marks = get().tuningMarks;
      }
      return true;
    } catch (e) {
      // The caller says that it was not saved; why the site refuses is only in the server's answer.
      if (api.isRefused(e) && generation === asked) {
        fail(e, 'piano', 'The marks couldn’t be changed.');
        void get().reloadPiano();
      }
      return false;
    }
  };
  const isString = (midi: number, string: string) => (m: StringTuning) => m.midi_note === midi && m.string === string;

  /** A piano as it is now, in the list and, when it is open, on its pages. */
  const showPiano = (piano: Session) => {
    const now = withTried(piano);
    set(({ sessions, currentSession, selectedMidi }) => ({
      // What came with the list stays: a single piano comes without it.
      sessions: sessions.map((p) => (p.id === now.id ? { ...p, ...now } : p)),
      ...(currentSession?.id === now.id && {
        currentSession: now,
        // Fewer keys: the note in hand is one that the piano still has.
        selectedMidi: selectedMidi && Math.min(now.key_max, Math.max(now.key_min, selectedMidi)),
      }),
    }));
  };

  return {
    sessions: [],
    sessionsStatus: 'idle',
    pianoStatus: 'loading',
    currentSession: null,
    ...emptyPianoData(),
    selectedMidi: null,
    noteIsDefault: false,
    loadTuningMarks: () =>
      poll('marks', async (sessionId, accept) => {
        try {
          const stored = await api.getTuningProgress(sessionId);
          if (accept()) set({ tuningMarks: trialOf(get().currentSession)?.marks ?? stored, tuningMarksState: 'ready' });
        } catch (e) {
          if (get().currentSession?.id === sessionId && get().tuningMarksState === 'loading') set({ tuningMarksState: 'failed' });
          throw e;
        }
      }),
    saveMark: (midi, string, mark) => changeMarks(async (id, store) => {
      const saved = store ? await api.markString(id, midi, string, mark)
        : { ...EMPTY_MARK, ...mark, session_id: id, midi_note: midi, string, tuned_at: new Date().toISOString() };
      return (marks) => [...marks.filter((m) => !isString(midi, string)(m)), saved];
    }),
    removeMark: (midi, string) => changeMarks(async (id, store) => {
      try {
        if (store) await api.unmarkString(id, midi, string);
      } catch (e) {
        // Already gone is what was asked for.
        if (!(e instanceof api.ApiError && e.status === 404)) throw e;
      }
      return (marks) => marks.filter((m) => !isString(midi, string)(m));
    }),
    clearMarks: async (piano) => {
      const trial = trialOf(piano);
      try {
        if (trial) trial.marks = [];
        else await api.clearTuningProgress(piano.id);
      } catch (e) {
        if (api.isRefused(e)) fail(e, null, 'The marks couldn’t be changed.');
        return false;
      }
      if (get().currentSession?.id === piano.id) {
        shown.marks = ++requests;
        set({ tuningMarks: [], tuningMarksState: 'ready' });
      }
      // The Pianos page counts from the list.
      set(({ sessions }) => ({
        sessions: sessions.map((p) => (p.id === piano.id && p.overview ? { ...p, overview: { ...p.overview, marks: [] } } : p)),
      }));
      return true;
    },
    takeTried: (pianoId, sound, tried) => {
      const trial = trialOf({ id: pianoId, mine: false });
      if (trial) keepTake(trial, tried.midi_note, sound, tried);
      const { currentSession } = get();
      if (currentSession?.id !== pianoId || currentSession.mine) return;
      const { midi_note: midi, status, result } = tried;
      set((state) => ({
        triedOnly: state.keyStatuses[midi] === undefined ? [...state.triedOnly, midi] : state.triedOnly,
        keyStatuses: { ...state.keyStatuses, [midi]: status },
        analysisResults: { ...state.analysisResults, [midi]: result },
      }));
    },
    tryLayout: (piano, layout) => {
      const trial = trialOf(piano);
      if (!trial) return;
      trial.changes = { ...trial.changes, ...layout };
      showPiano(piano);
    },
    chooseTuning: (choice) => {
      const piano = get().currentSession;
      if (!piano) return Promise.resolve();
      const trial = trialOf(piano);
      if (trial) {
        trial.changes = { ...trial.changes, ...choice };
        showPiano(piano);
        return Promise.resolve();
      }
      const asked = generation;
      unsent++;
      set((state) => ({ choosing: { ...state.choosing, ...choice } }));
      sending = sending.then(async () => {
        try {
          const saved = await api.updateSession(piano.id, choice);
          // A piano asked for before this must not bring the old choice back.
          shown.piano = ++requests;
          showPiano(saved);
        } catch (e) {
          if (generation === asked) fail(e, 'piano', 'The choice for tuning wasn’t saved.', () => void get().chooseTuning(choice));
          else fail(e, null, `The choice for tuning “${piano.name}” wasn’t saved.`);
          if (api.isRefused(e)) void get().reloadPiano();
        }
        // While another one waits, what is on screen stays: from the last one on it is what the server has.
        if (--unsent === 0) set({ choosing: {} });
      });
      return sending;
    },
    accountChanged: async (signedIn) => {
      endedSaid = false;
      if (!signedIn) {
        set(({ sessions }) => ({ sessions: sessions.filter((p) => !p.private) }));
        if (get().currentSession?.private) closePiano();
      }
      const { pianoStatus } = get();
      if (wanted !== null && (pianoStatus === 'loading' || (signedIn && pianoStatus === 'notfound'))) void get().openPiano(wanted);
      await Promise.all([get().loadSessions(), get().reloadPiano()]);
      if (get().currentSession) await get().refreshPiano();
    },
    recordingSaved: (midi, version) => {
      shown.status = shown.results = ++requests;
      set((state) => {
        const analysisResults = { ...state.analysisResults };
        delete analysisResults[midi];
        return {
          recordingVersions: { ...state.recordingVersions, [midi]: version },
          keyStatuses: { ...state.keyStatuses, [midi]: 'analyzing' },
          analysisResults,
        };
      });
    },
    isPlaying: false,
    setIsPlaying: (playing: boolean) => set({ isPlaying: playing }),
    error: null,
    failure: null,
    setError: (message) => {
      errorSource = null;
      set({ error: message, failure: message === null ? null : plainFailure(message) });
    },
    reportPianoError: (pianoId, message) => {
      if (get().currentSession?.id !== pianoId) return;
      errorSource = 'piano';
      set({ error: message, failure: plainFailure(message) });
    },
    dismissFailure: () => {
      errorSource = null;
      set({ error: null, failure: null });
    },

    downloadPiano: async (piano) => {
      await attempt(async () => await saveFile(await api.getPianoData(piano.id)), 'The data couldn’t be downloaded.', () => void get().downloadPiano(piano));
    },

    loadSessions: async () => {
      // Keep the cards already on screen while reloading; only the first load shows a loading state.
      if (get().sessionsStatus !== 'ready') set({ sessionsStatus: 'loading' });
      // Only the newest answer counts: an older one can be for who was signed in before.
      const seq = ++listSeq;
      try {
        const sessions = await api.getSessions();
        if (seq !== listSeq) return;
        set({ sessions: sessions.map(withTried), sessionsStatus: 'ready' });
      } catch (e) {
        if (seq !== listSeq) return;
        // No toast: the Pianos page says it in place, with its own Try again.
        set({ sessionsStatus: 'failed', error: api.errorMessage(e) });
      }
    },

    openPiano: async (id: number) => {
      const seq = ++openSeq;
      const request = ++requests;
      wanted = id;
      const already = get().currentSession?.id === id;
      set({ pianoStatus: already ? 'ready' : 'loading' });
      try {
        const piano = await api.getSession(id);
        if (seq !== openSeq) return;
        if (already) {
          if (request >= shown.piano) showPiano(piano);
        } else {
          get().setCurrentSession(piano);
        }
        set({ pianoStatus: 'ready' });
        void get().refreshPiano();
      } catch (e) {
        if (seq !== openSeq) return;
        if (!isMissing(e)) set({ pianoStatus: 'failed' });
        else if (get().currentSession?.id === id) void pianoGone();
        else {
          set({ pianoStatus: 'notfound' });
          void isSignedOutOf(get().sessions.find((p) => p.id === id));
        }
      }
    },

    refreshPiano: async () => {
      await Promise.all([get().pollAnalysisStatus(), get().loadAnalysisResults(), get().loadTuningRuns(), get().loadTuningMarks()]);
    },

    pollWork: async () => {
      const { tuningRuns, loadTuningRuns, loadAnalysisResults, loadTuningMarks, pollAnalysisStatus } = get();
      await Promise.all([
        // Loads the results itself when a note has changed.
        pollAnalysisStatus(),
        ...(behind.has('results') ? [loadAnalysisResults()] : []),
        ...(behind.has('runs') || tuningRuns.some(isActive) ? [loadTuningRuns()] : []),
        ...(behind.has('marks') ? [loadTuningMarks()] : []),
      ]);
    },

    reloadPiano: () =>
      poll('piano', async (id, accept) => {
        const piano = await api.getSession(id);
        if (accept()) showPiano(piano);
      }),

    createSession: async (data: SessionCreate) => {
      const opened = openSeq;
      let created: Session | null = null;
      await attempt(async () => {
        const session = await api.createSession(data);
        created = session;
        set((state) => ({ sessions: [session, ...state.sessions] }));
        if (openSeq === opened) get().setCurrentSession(session);
      }, 'The piano couldn’t be created.');
      return created;
    },

    deleteSession: (id: number) =>
      attempt(async () => {
        await api.deleteSession(id);
        set((state) => ({
          sessions: state.sessions.filter((s) => s.id !== id),
          ...(state.currentSession?.id === id
            ? { currentSession: null, ...forgetPiano(), selectedMidi: null }
            : {}),
        }));
      }, 'The piano couldn’t be deleted.'),

    updateSession: (id: number, data: SessionUpdate) =>
      attempt(async () => {
        showPiano(await api.updateSession(id, data));
      }, 'The piano couldn’t be saved.'),

    setCurrentSession: (session: Session) => {
      const defaultMidi = 69 >= session.key_min && 69 <= session.key_max ? 69 : session.key_min;
      set({
        currentSession: withTried(session),
        ...forgetPiano(),
        selectedMidi: defaultMidi,
        noteIsDefault: true,
      });
    },

    setSelectedMidi: (midi: number | null) => {
      set({ selectedMidi: midi, noteIsDefault: false });
    },
    leaveNoteToGuide: () => set({ noteIsDefault: true }),
    recordAllKeys: [],
    setRecordAllKeys: (pianoId, all) =>
      set(({ recordAllKeys }) => ({ recordAllKeys: [...recordAllKeys.filter((id) => id !== pianoId), ...(all ? [pianoId] : [])] })),

    pollAnalysisStatus: () =>
      poll('status', async (sessionId, accept) => {
        const statusMap = await api.getAnalysisStatus(sessionId);
        if (!accept()) return;
        const keyStatuses: NoteMap<KeyStatus> = {};
        for (const [noteStr, status] of Object.entries(statusMap)) {
          keyStatuses[parseInt(noteStr, 10)] = status as KeyStatus;
        }
        const takes = trialOf(get().currentSession)?.takes ?? {};
        const triedOnly = Object.keys(takes).map(Number).filter((midi) => keyStatuses[midi] === undefined);
        for (const [midi, take] of Object.entries(takes)) keyStatuses[Number(midi)] = take.status;
        const before = get().keyStatuses;
        const changed =
          Object.keys(keyStatuses).length !== Object.keys(before).length ||
          Object.entries(keyStatuses).some(([n, st]) => before[Number(n)] !== st);
        set({ keyStatuses, triedOnly });
        // A note changed (new take, finished analysis): its results are out of date too.
        if (changed) void get().loadAnalysisResults();
      }),

    loadAnalysisResults: () =>
      poll('results', async (sessionId, accept) => {
        const [results, recordings] = await Promise.all([
          api.getAnalysisResults(sessionId),
          api.getRecordings(sessionId),
        ]);
        if (!accept()) return;
        const midiCount: Record<number, number> = {};
        for (const rec of recordings) {
          midiCount[rec.midi_note] = (midiCount[rec.midi_note] ?? 0) + 1;
        }
        const duplicateNotes = Object.entries(midiCount)
          .filter(([, n]) => n > 1)
          .map(([m]) => Number(m));
        const analysisResults = resultsByNote(recordings, results);
        for (const [midi, take] of Object.entries(trialOf(get().currentSession)?.takes ?? {})) analysisResults[Number(midi)] = take.result;
        const recordingVersions: NoteMap<string> = {};
        for (const rec of recordings) recordingVersions[rec.midi_note] = rec.updated_at;
        set({ analysisResults, analysisResultsLoaded: true, duplicateNotes, recordingVersions });
      }),

    loadTuningRuns: () =>
      poll('runs', async (sessionId, accept) => {
        const trial = trialOf(get().currentSession);
        // Trial runs are not in the server's list: each that is not done is asked for by itself, until the server has forgotten it.
        const [stored, ...tried] = await Promise.all([
          api.getTuningRuns(sessionId),
          ...(trial?.runs ?? []).map((r) => (isActive(r) ? api.getTuningRun(sessionId, r.id).catch(goneIsNull) : r)),
        ]);
        if (!accept()) return;
        const kept = tried.filter((r) => r !== null).reduce(withRun, []);
        if (trial) trial.runs = kept;
        set({ tuningRuns: [...stored, ...kept], tuningRunsLoaded: true });
      }),

    startTuningRun: async (algorithm: string, profile?: string, pianoId?: number) => {
      const sessionId = pianoId ?? get().currentSession?.id;
      if (sessionId === undefined) return false;
      return attemptOnPiano(sessionId, async (isCurrent) => {
        const run = await (profile ? api.createTuningRun(sessionId, algorithm, profile) : api.createTuningRun(sessionId, algorithm));
        if (!isCurrent()) return;
        // A list of runs asked for before this one existed must not take it away again.
        shown.runs = ++requests;
        const trial = trialOf(get().currentSession);
        if (run.id < 0) {
          // A trial run of the person's own piano: the server does not know them any more.
          if (!trial) throw api.sessionEnded();
          trial.runs = withRun(trial.runs, run);
        }
        set((state) => ({ tuningRuns: withRun(state.tuningRuns, run) }));
        // That also drops a first list still on its way, so ask for it anew.
        if (!get().tuningRunsLoaded) void get().loadTuningRuns();
      }, 'The curve couldn’t be calculated.', () => void get().startTuningRun(algorithm, profile, sessionId));
    },

    analyse: async (methods) => {
      const { currentSession, analysing } = get();
      if (!currentSession || analysing) return;
      const sessionId = currentSession.id;
      // Our own token, checked like the progress object of `remeasureOutOfDate`.
      const token = Symbol();
      set({ analysing: token });
      const isCurrent = () => get().analysing === token;
      try {
        // The curves are computed from the stored note measurements, so those are brought up to date first.
        if (currentSession.mine && !(await get().remeasureOutOfDate())) return;
        for (const { algorithm, profile } of methods) {
          if (!isCurrent()) return;
          await get().startTuningRun(algorithm, profile, sessionId);
        }
      } finally {
        if (isCurrent()) set({ analysing: null });
      }
    },

    remeasureOutOfDate: async () => {
      const { currentSession, analysisResults, remeasuring } = get();
      if (!currentSession || remeasuring) return false;
      const sessionId = currentSession.id;
      const notes = Object.keys(analysisResults).map(Number).filter((m) => analysisResults[m]?.out_of_date === true);
      if (notes.length === 0) return true;
      // Our own progress object: once the store holds another (or none), the piano was left and nothing here applies.
      let progress = { done: 0, total: notes.length };
      set({ remeasuring: progress });
      const isCurrent = () => get().currentSession?.id === sessionId && get().remeasuring === progress;
      try {
        const asked = await attemptOnPiano(sessionId, async () => {
          for (const midi of notes) {
            if (!isCurrent()) return;
            // A note that is being measured already only has to be waited for.
            if (get().keyStatuses[midi] !== 'analyzing') await api.analyzeRecording(sessionId, midi);
          }
        }, 'The notes couldn’t be measured again.');
        if (!asked) return false;
        while (isCurrent()) {
          // A failed poll is tried again: the server goes on measuring.
          const statuses = await api.getAnalysisStatus(sessionId).catch(() => null);
          if (statuses && isCurrent()) {
            const busy = notes.filter((m) => statuses[String(m)] === 'analyzing').length;
            progress = { done: notes.length - busy, total: notes.length };
            set({ remeasuring: progress });
            if (busy === 0) {
              await Promise.all([get().pollAnalysisStatus(), get().loadAnalysisResults()]);
              return isCurrent();
            }
          }
          await new Promise((resolve) => setTimeout(resolve, REMEASURE_POLL_MS));
        }
        return false;
      } finally {
        if (get().remeasuring === progress) set({ remeasuring: null });
      }
    },

    resetRecordings: async (pianoId) => {
      const isOpen = () => get().currentSession?.id === pianoId;
      const act = async () => {
        await api.resetSessionRecordings(pianoId);
        // The server has removed the recordings, their results and the runs: known to be empty, nothing to load.
        if (isOpen()) {
          set({ ...forgetPiano(), analysisResultsLoaded: true, tuningRunsLoaded: true });
          void get().loadTuningMarks();   // recording again keeps what was tuned
        }
        // Another piano may have been opened in the meantime; the list shows this one in any case.
        if (get().sessionsStatus === 'ready') void get().loadSessions();
      };
      const what = 'The recordings couldn’t be deleted.';
      return isOpen() ? attemptOnPiano(pianoId, act, what) : attempt(act, what);
    },
  };
});
