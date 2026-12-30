/** Opening the microphone into a running AudioContext: the steps Record and Tune share. */
import { micError, openInput, routeChannel, type InputInfo } from './mic';
import { useInputStore } from '../stores/input';

/** resume() can stay pending without a user gesture (Safari); give up after this long. */
const RESUME_TIMEOUT_MS = 1500;

export interface Microphone {
  ctx: AudioContext;
  /** What everything listens to: the stream, or one channel of it. */
  source: AudioNode;
  stream: MediaStream;
  /** The input that was opened: its name, channels and any browser processing still on. */
  input: InputInfo;
}

/** A context can be created suspended (autoplay policy, Safari) and then delivers silence: true if it runs now. */
async function resumed(ctx: AudioContext): Promise<boolean> {
  let timer: ReturnType<typeof setTimeout> | undefined;
  try {
    await Promise.race([
      ctx.resume(),
      new Promise<void>((resolve) => { timer = setTimeout(resolve, RESUME_TIMEOUT_MS); }),
    ]);
  } catch {
    // the state says whether it runs
  } finally {
    clearTimeout(timer);
  }
  return ctx.state !== 'suspended';
}

/**
 * Open the chosen input with its audio running. Throws when that fails (`classifyMicError` names the reason), after
 * releasing whatever was already opened. With `isCancelled`, resolves to null (and releases) once it answers true.
 * The caller says in the input store which input is active.
 */
export function openMicrophone(sampleRate: number): Promise<Microphone>;
export function openMicrophone(sampleRate: number, isCancelled: () => boolean): Promise<Microphone | null>;
export async function openMicrophone(sampleRate: number, isCancelled: () => boolean = () => false): Promise<Microphone | null> {
  const selection = useInputStore.getState().selection;
  const { stream, info } = await openInput(sampleRate, selection);
  let ctx: AudioContext | null = null;
  const release = () => {
    stream.getTracks().forEach((t) => t.stop());
    void ctx?.close();
  };
  // Cancelled while the permission prompt was open: release the late stream.
  if (isCancelled()) { release(); return null; }
  let source: AudioNode;
  try {
    ctx = new AudioContext({ sampleRate });
    const running = await resumed(ctx);
    if (isCancelled()) { release(); return null; }
    if (!running) throw micError('suspended');
    source = routeChannel(ctx, stream, selection.channel, info.channels);
  } catch (e) {
    release();
    throw e;
  }
  void useInputStore.getState().refreshDevices(); // labels are available now that permission is granted
  stream.getAudioTracks().forEach((t) => { t.onended = () => useInputStore.getState().inputLost(); });
  return { ctx, source, stream, input: info };
}
