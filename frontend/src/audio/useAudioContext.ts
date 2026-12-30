import { useCallback, useEffect, useRef } from 'react';
import { classifyMicError, type MicError } from './mic';
import { openMicrophone, type Microphone } from './openMicrophone';
import { useInputStore } from '../stores/input';

const SAMPLE_RATE = 44100;

export type AudioHandle = Omit<Microphone, 'input'> & Partial<Pick<Microphone, 'input'>>;

type OpenResult =
  | { ok: true; handle: AudioHandle }
  | { ok: false; cancelled: true }
  | { ok: false; cancelled: false; error: MicError };

interface UseAudioContextReturn {
  handle: AudioHandle | null;
  /** Open the microphone. Resolves with `cancelled` if close() or another open() ran meanwhile. */
  open(): Promise<OpenResult>;
  close(): void;
}

export function useAudioContext(): UseAudioContextReturn {
  const handleRef = useRef<AudioHandle | null>(null);
  // Bumped by every open() and close(); a getUserMedia result is only used if it is still current.
  const seqRef = useRef(0);

  const close = useCallback(() => {
    seqRef.current += 1;
    const h = handleRef.current;
    if (!h) return;
    h.stream.getTracks().forEach((t) => { t.onended = null; t.stop(); });
    void h.ctx.close();
    handleRef.current = null;
    useInputStore.getState().setActive(null);
  }, []);

  const open = useCallback(async (): Promise<OpenResult> => {
    close(); // tear down any existing stream first
    const seq = seqRef.current;
    const isCancelled = () => seq !== seqRef.current;
    let handle: Microphone | null;
    try {
      handle = await openMicrophone(SAMPLE_RATE, isCancelled);
    } catch (e) {
      if (isCancelled()) return { ok: false, cancelled: true };
      return { ok: false, cancelled: false, error: classifyMicError(e) };
    }
    if (!handle) return { ok: false, cancelled: true };
    handleRef.current = handle;
    useInputStore.getState().setActive(handle.input);
    return { ok: true, handle };
  }, [close]);

  // Cleanup on unmount
  useEffect(() => () => close(), [close]);

  // Expose current handle via a getter so callers always see the latest
  return {
    get handle() {
      return handleRef.current;
    },
    open,
    close,
  };
}
