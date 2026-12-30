/**
 * Microphone access: one place that turns getUserMedia failures into a reason
 * and a plain message saying what the user can do about it.
 */

type MicErrorKind = 'blocked' | 'no-device' | 'input-missing' | 'busy' | 'insecure' | 'suspended' | 'interrupted' | 'unknown';

export interface MicError {
  kind: MicErrorKind;
  /** What happened, in plain words. */
  message: string;
  /** What to do about it. */
  hint: string;
}

const MESSAGES: Record<MicErrorKind, { message: string; hint: string }> = {
  blocked: {
    message: 'Microphone access is blocked.',
    hint: 'Allow it for this site with the icon in the address bar, then press Start mic again.',
  },
  'no-device': {
    message: 'No microphone was found.',
    hint: 'Connect one, check the sound settings of your computer, then press Start mic again.',
  },
  'input-missing': {
    message: 'The input you chose isn’t connected.',
    hint: 'Connect it or choose another input, then press Start mic again.',
  },
  busy: {
    message: 'The microphone is in use or can’t be started.',
    hint: 'Close other apps or tabs that use it, then press Start mic again.',
  },
  insecure: {
    message: 'This page can’t use the microphone.',
    hint: 'Browsers only allow it on https:// addresses and on localhost, so open the app there.',
  },
  suspended: {
    message: 'The browser didn’t start listening.',
    hint: 'Press Start mic again, and check that this tab isn’t muted.',
  },
  interrupted: {
    message: 'The microphone was interrupted.',
    hint: 'Press Start mic to go on.',
  },
  unknown: {
    message: 'The microphone couldn’t be started.',
    hint: 'Reload the page and try again.',
  },
};

export function micError(kind: MicErrorKind): MicError {
  return { kind, ...MESSAGES[kind] };
}

/** Map whatever getUserMedia (or our own checks) threw to a MicError. */
export function classifyMicError(err: unknown): MicError {
  if (err && typeof err === 'object' && 'kind' in err && 'hint' in err) {
    return err as MicError;
  }
  const name = err && typeof err === 'object' && 'name' in err ? String((err as { name: unknown }).name) : '';
  switch (name) {
    case 'NotAllowedError':
    case 'PermissionDeniedError':
    case 'SecurityError':
      return micError('blocked');
    case 'NotFoundError':
    case 'DevicesNotFoundError':
    case 'OverconstrainedError':
      return micError('no-device');
    case 'NotReadableError':
    case 'TrackStartError':
    case 'AbortError':
      return micError('busy');
    case 'TypeError':
      // Older browsers throw TypeError when getUserMedia is called on an insecure origin.
      return micError('insecure');
    default:
      return micError('unknown');
  }
}

export function formatMicError(e: MicError): string {
  return `${e.message} ${e.hint}`;
}

/** Throws a MicError when the page cannot use the microphone at all. */
function assertMicAvailable(): void {
  const insecure = typeof window !== 'undefined' && window.isSecureContext === false;
  if (insecure || typeof navigator === 'undefined' || !navigator.mediaDevices?.getUserMedia) {
    throw micError('insecure');
  }
}

/** getUserMedia with the shared error mapping. Rejects with a MicError. */
export async function requestMicStream(audio: MediaTrackConstraints): Promise<MediaStream> {
  assertMicAvailable();
  try {
    return await navigator.mediaDevices.getUserMedia({ audio });
  } catch (e) {
    const wanted = audio.deviceId !== undefined && typeof audio.deviceId === 'object' && 'exact' in audio.deviceId;
    if (wanted && e && typeof e === 'object' && (e as { name?: string }).name === 'OverconstrainedError') {
      throw micError('input-missing');
    }
    throw classifyMicError(e);
  }
}

// ── Input choice: device, channel, and browser audio processing ────────────────

/** Which channel of a two-channel input to listen to. */
export type ChannelChoice = 'mix' | '1' | '2';

export interface InputSelection {
  /** Exact device id, or null for the browser's default input. */
  deviceId: string | null;
  channel: ChannelChoice;
}

export const DEFAULT_SELECTION: InputSelection = { deviceId: null, channel: 'mix' };

/** Plain labels for the channel choices. */
export const CHANNEL_LABEL: Record<ChannelChoice, string> = {
  mix: 'Both channels (half as loud if only one is used)',
  '1': 'Channel 1 only',
  '2': 'Channel 2 only',
};

/**
 * What we ask the browser for. All three automatic processing steps are off: they change
 * the level and the spectrum and would distort the measurements. Two channels are requested
 * when available, so a line signal that is only on input 2 is not lost.
 */
export function micConstraints(sampleRate: number, sel: InputSelection = DEFAULT_SELECTION): MediaTrackConstraints {
  const c: MediaTrackConstraints = {
    sampleRate,
    channelCount: { ideal: 2 },
    echoCancellation: false,
    noiseSuppression: false,
    autoGainControl: false,
  };
  if (sel.deviceId) c.deviceId = { exact: sel.deviceId };
  return c;
}

export interface InputInfo {
  label: string;
  deviceId: string | null;
  /** Channels the device delivers (1 when unknown). */
  channels: number;
  /** The choice it was opened with. */
  chosen: InputSelection;
  /** Names of automatic processing steps the browser still reports as on. */
  processingOn: string[];
}

/** Read what the browser actually gave us, which may differ from what we asked for. */
export function inspectStream(stream: MediaStream, chosen: InputSelection): InputInfo {
  const track = stream.getAudioTracks?.()[0];
  const settings = (track?.getSettings?.() ?? {}) as MediaTrackSettings;
  const processingOn: string[] = [];
  if (settings.echoCancellation === true) processingOn.push('echo cancellation');
  if (settings.noiseSuppression === true) processingOn.push('noise suppression');
  if (settings.autoGainControl === true) processingOn.push('automatic gain control');
  return {
    label: track?.label || 'Default input',
    deviceId: settings.deviceId ?? null,
    channels: settings.channelCount ?? 1,
    chosen,
    processingOn,
  };
}

/**
 * Whether the next start would listen to something else than the input that is open now. The default input counts as another
 * one than a chosen device: which one it is, is only known once it is open.
 */
export function changesInput(sel: InputSelection, open: InputInfo): boolean {
  const sameDevice = sel.deviceId === open.chosen.deviceId || (sel.deviceId !== null && sel.deviceId === open.deviceId);
  return !sameDevice || (open.channels >= 2 && sel.channel !== open.chosen.channel);
}

/** Warning text for processing the browser would not turn off, or null when all is off. */
export function processingWarning(info: Pick<InputInfo, 'processingOn'>): string | null {
  if (info.processingOn.length === 0) return null;
  return `Your browser still changes the sound (${info.processingOn.join(', ')}), so measurements are less reliable. Turn that off in the sound settings if you can.`;
}

interface OpenedInput {
  stream: MediaStream;
  info: InputInfo;
}

/** Open the chosen input with processing off and report what the browser really provided. */
export async function openInput(sampleRate: number, sel: InputSelection = DEFAULT_SELECTION): Promise<OpenedInput> {
  const stream = await requestMicStream(micConstraints(sampleRate, sel));
  return { stream, info: inspectStream(stream, sel) };
}

/**
 * The node everything else listens to. For a two-channel input with channel 1 or 2 chosen,
 * that channel alone; otherwise the stream as it arrives (stereo is averaged by Web Audio).
 */
export function routeChannel(ctx: AudioContext, stream: MediaStream, channel: ChannelChoice, channels: number): AudioNode {
  const source = ctx.createMediaStreamSource(stream);
  if (channels < 2 || channel === 'mix') return source;
  const splitter = ctx.createChannelSplitter(2);
  const gain = ctx.createGain();
  source.connect(splitter);
  splitter.connect(gain, channel === '1' ? 0 : 1);
  return gain;
}
