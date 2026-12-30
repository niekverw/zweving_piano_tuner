import { AudioEngine } from './audioEngine';
import { getRecordingWavUrl, errorMessage } from '../api/client';
import { useSessionStore } from '../stores/session';
import { trialOf } from '../stores/trial';

/** The recording that sounds, or is about to. One for the whole app: its engine is shared by whatever listens to it. */
let current: { audio: HTMLAudioElement; engine: AudioEngine } | null = null;

const setIsPlaying = (playing: boolean) => useSessionStore.getState().setIsPlaying(playing);

function stop(): void {
  if (current) {
    const { audio, engine } = current;
    current = null;
    audio.onended = null;
    audio.pause();
    audio.src = '';
    engine.dispose();
  }
  setIsPlaying(false);
}

async function play(midi: number): Promise<void> {
  const { currentSession, recordingVersions, reportPianoError } = useSessionStore.getState();
  if (!currentSession) return;
  stop();
  const audio = new Audio();
  audio.crossOrigin = 'anonymous';
  // The version changes with every new take. Without one (not loaded yet) use a fresh value, never none.
  audio.src = trialOf(currentSession)?.takes[midi]?.url ?? getRecordingWavUrl(currentSession.id, midi, recordingVersions[midi] ?? `t${Date.now()}`);
  audio.onended = stop;
  const mine = { audio, engine: AudioEngine.createFromElement(audio) };
  current = mine;
  try {
    await audio.play();
    if (current === mine) setIsPlaying(true);
  } catch (e) {
    // Stopping, or playing another note, makes the browser reject the play() that was still starting: no failure.
    if (current !== mine) return;
    stop();
    reportPianoError(currentSession.id, `The recording couldn’t be played: ${errorMessage(e)}`);
  }
}

/** Plays and stops the recordings, and gives the engine that hears them (for pitch detection). */
export function useRecordingPlayback() {
  const isPlaying = useSessionStore((s) => s.isPlaying);
  return { isPlaying, playbackEngine: isPlaying ? current?.engine ?? null : null, play, stop };
}
