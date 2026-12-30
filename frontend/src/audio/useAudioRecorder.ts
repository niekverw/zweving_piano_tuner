import { useCallback, useEffect, useRef } from 'react';
import { encodeWAV } from './encodeWAV';
import type { AudioHandle } from './useAudioContext';

/** Which piano and key a take belongs to. Fixed when recording STARTS. */
interface RecordingTarget {
  sessionId: number;
  midi: number;
}

export interface RecordedTake extends RecordingTarget {
  blob: Blob;
}

interface UseAudioRecorderOptions {
  /** Called once with the finished take (timer elapsed or stop()). Never called after cancel(). */
  onTake(take: RecordedTake): void;
  /** Called when the recording ended without usable audio. */
  onError?(message: string): void;
  /** The sound of the take as it comes in: the lead-in first, then each buffer. */
  onSound?(samples: Float32Array, sampleRate: number): void;
}

interface UseAudioRecorderReturn {
  /**
   * Start keeping the last moments of sound for ONE piano and note. A take started for the same
   * target includes that sound as its lead-in. Arming again, for any target, forgets the old sound,
   * so a take never contains sound from before the key was selected.
   */
  arm(handle: AudioHandle, target: RecordingTarget): void;
  /** Stop keeping sound (microphone closed, or no note selected). */
  disarm(): void;
  start(handle: AudioHandle, target: RecordingTarget, durationMs?: number): void;
  /** Finish early and deliver the take. */
  stop(): void;
  /** Throw the recording away: clears the timer, disconnects the processor, drops samples. */
  cancel(): void;
}

/**
 * Sound kept from before the detected onset: 300 ms, plus 100 ms for the time the onset detector
 * needs to notice the attack, so that about 300 ms of lead-in really precedes the attack.
 */
export const PRE_ROLL_MS = 400;
/** A sample this close to full scale counts as clipped. */
const CLIP_LEVEL = 0.999;
/** Fewer clipped samples than this are ignored as a glitch. */
const CLIP_MIN_SAMPLES = 3;
const CLIPPED_MESSAGE = 'Too loud: turn the input down and record again.';

/** Number of samples at (or beyond) full scale. */
export function countClipped(samples: Float32Array): number {
  let n = 0;
  for (let i = 0; i < samples.length; i++) if (Math.abs(samples[i]) >= CLIP_LEVEL) n++;
  return n;
}

/** Minimum recording length: one ScriptProcessor buffer (~93ms at 44100 Hz). */
const MIN_RECORDING_MS = 93;

interface ActiveRecording {
  target: RecordingTarget;
  processor: ScriptProcessorNode;
  source: AudioNode;
  samples: Float32Array[];
  sampleRate: number;
  timer: ReturnType<typeof setTimeout>;
  clipped: number;
}

/** The rolling buffer: recent sound for one target, from the moment it was armed. */
interface Ring {
  handle: AudioHandle;
  target: RecordingTarget;
  processor: ScriptProcessorNode;
  chunks: Float32Array[];
  length: number;
}

export function useAudioRecorder(options: UseAudioRecorderOptions): UseAudioRecorderReturn {
  const activeRef = useRef<ActiveRecording | null>(null);
  const ringRef = useRef<Ring | null>(null);
  /** What to listen to again after a take ends or is cancelled. */
  const armedFor = useRef<{ handle: AudioHandle; target: RecordingTarget } | null>(null);
  const disposedRef = useRef(false);
  const optionsRef = useRef(options);
  useEffect(() => { optionsRef.current = options; });

  const teardown = useCallback((rec: ActiveRecording) => {
    clearTimeout(rec.timer);
    rec.processor.onaudioprocess = null;
    try { rec.source.disconnect(rec.processor); } catch { /* not connected */ }
    rec.processor.disconnect();
    rec.samples = [];
    if (activeRef.current === rec) activeRef.current = null;
  }, []);

  const dropRing = useCallback(() => {
    const ring = ringRef.current;
    if (!ring) return;
    ring.processor.onaudioprocess = null;
    try { ring.handle.source.disconnect(ring.processor); } catch { /* not connected */ }
    try { ring.processor.disconnect(); } catch { /* not connected */ }
    ringRef.current = null;
  }, []);

  const arm = useCallback((handle: AudioHandle, target: RecordingTarget) => {
    armedFor.current = { handle, target: { sessionId: target.sessionId, midi: target.midi } };
    // A take in progress keeps its own target. It is cancelled by the caller when the key changes.
    if (activeRef.current) return;
    dropRing(); // always start empty: nothing from before this selection may enter a take
    const processor = handle.ctx.createScriptProcessor(4096, 1, 1);
    const ring: Ring = { handle, target: { sessionId: target.sessionId, midi: target.midi }, processor, chunks: [], length: 0 };
    const keep = Math.ceil((PRE_ROLL_MS * handle.ctx.sampleRate) / 1000);
    processor.onaudioprocess = (e) => {
      if (ringRef.current !== ring) return;
      const chunk = new Float32Array(e.inputBuffer.getChannelData(0));
      ring.chunks.push(chunk);
      ring.length += chunk.length;
      while (ring.chunks.length > 1 && ring.length - ring.chunks[0].length >= keep) {
        ring.length -= ring.chunks.shift()!.length;
      }
    };
    handle.source.connect(processor);
    processor.connect(handle.ctx.destination);
    ringRef.current = ring;
  }, [dropRing]);

  const disarm = useCallback(() => {
    armedFor.current = null;
    dropRing();
  }, [dropRing]);

  /** After a take ends: listen again for the same note, starting from an empty buffer. */
  const rearm = useCallback(() => {
    const a = armedFor.current;
    if (a && !disposedRef.current) arm(a.handle, a.target);
  }, [arm]);

  const cancel = useCallback(() => {
    const rec = activeRef.current;
    if (!rec) return;
    teardown(rec);
    rearm();
  }, [teardown, rearm]);

  const finish = useCallback((rec: ActiveRecording) => {
    // A stale timer (for a recording that was cancelled or replaced) must do nothing.
    if (activeRef.current !== rec) return;
    const chunks = rec.samples;
    const { target, sampleRate, clipped } = rec;
    teardown(rec);
    rearm();

    const totalLen = chunks.reduce((s, c) => s + c.length, 0);
    if (totalLen < Math.floor((MIN_RECORDING_MS * sampleRate) / 1000)) {
      optionsRef.current.onError?.('The recording is too short. Check the microphone.');
      return;
    }
    if (clipped >= CLIP_MIN_SAMPLES) {
      optionsRef.current.onError?.(CLIPPED_MESSAGE);
      return;
    }
    const merged = new Float32Array(totalLen);
    let offset = 0;
    for (const chunk of chunks) {
      merged.set(chunk, offset);
      offset += chunk.length;
    }
    optionsRef.current.onTake({ ...target, blob: encodeWAV(merged, sampleRate) });
  }, [teardown, rearm]);

  const start = useCallback(
    (handle: AudioHandle, target: RecordingTarget, durationMs = 4000) => {
      if (activeRef.current) teardown(activeRef.current);
  
      // Lead-in: only from a buffer armed for exactly this piano, note and audio context.
      const ring = ringRef.current;
      const usable = ring !== null && ring.handle.ctx === handle.ctx && ring.target.sessionId === target.sessionId && ring.target.midi === target.midi;
      const lead: Float32Array[] = usable ? [...ring.chunks] : [];
      let clipped = 0;
      for (const c of lead) clipped += countClipped(c);
      if (usable) {
        // Trim the lead-in to PRE_ROLL_MS: the buffer is chunk-sized, so it holds a little more.
        const keep = Math.ceil((PRE_ROLL_MS * handle.ctx.sampleRate) / 1000);
        const total = lead.reduce((n, c) => n + c.length, 0);
        if (total > keep) {
          const first = lead[0];
          const cut = Math.min(first.length, total - keep);
          lead[0] = first.subarray(cut);
        }
      }
      dropRing();

      // ScriptProcessorNode: 4096-sample buffer, 1 in, 1 out channel
      const processor = handle.ctx.createScriptProcessor(4096, 1, 1);
      const rec: ActiveRecording = {
        target: { sessionId: target.sessionId, midi: target.midi },
        processor,
        source: handle.source,
        samples: lead,
        sampleRate: handle.ctx.sampleRate,
        timer: setTimeout(() => finish(rec), durationMs),
        clipped,
      };
      activeRef.current = rec;
      for (const chunk of lead) optionsRef.current.onSound?.(chunk, rec.sampleRate);

      processor.onaudioprocess = (e) => {
        if (activeRef.current !== rec) return;
        const chunk = new Float32Array(e.inputBuffer.getChannelData(0));
        rec.clipped += countClipped(chunk);
        rec.samples.push(chunk);
        optionsRef.current.onSound?.(chunk, rec.sampleRate);
      };
      handle.source.connect(processor);
      processor.connect(handle.ctx.destination);
    },
    [finish, teardown, dropRing],
  );

  const stop = useCallback(() => {
    if (activeRef.current) finish(activeRef.current);
  }, [finish]);

  // Leaving the screen mid-take discards it.
  useEffect(() => {
    disposedRef.current = false;
    return () => {
      disposedRef.current = true;
      if (activeRef.current) teardown(activeRef.current);
      armedFor.current = null;
      dropRing();
    };
  }, [teardown, dropRing]);

  return { arm, disarm, start, stop, cancel };
}
