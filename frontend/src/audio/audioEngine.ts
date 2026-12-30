import type { InputInfo } from './mic';
import { openMicrophone } from './openMicrophone';
import { useInputStore } from '../stores/input';

/**
 * The inputs of the engines that are open, newest last. A start that was overtaken (React starts twice in development;
 * leaving and returning while the permission prompt is up) still makes an engine and throws it away: that must not
 * report the microphone off while another engine is listening.
 */
const openInputs: InputInfo[] = [];

export class AudioEngine {
  readonly ctx: AudioContext;
  readonly source: AudioNode;
  readonly stream: MediaStream | null;
  /** The input that was opened (null when analysing a recording). */
  readonly input: InputInfo | null;
  private _isDisposed = false;

  private constructor(
    ctx: AudioContext,
    source: AudioNode,
    stream: MediaStream | null,
    input: InputInfo | null = null,
  ) {
    this.input = input;
    this.ctx = ctx;
    this.source = source;
    this.stream = stream;
  }

  /** Rejects with the reason the microphone or its audio could not be started. */
  static async create(): Promise<AudioEngine> {
    const { ctx, source, stream, input } = await openMicrophone(44100);
    openInputs.push(input);
    useInputStore.getState().setActive(input);
    return new AudioEngine(ctx, source, stream, input);
  }

  /** Create an engine that analyses an <audio> element instead of the microphone. */
  static createFromElement(audioEl: HTMLAudioElement): AudioEngine {
    const ctx = new AudioContext();
    const source = ctx.createMediaElementSource(audioEl);
    // Route through the context so we can also hear the playback
    source.connect(ctx.destination);
    return new AudioEngine(ctx, source, null);
  }

  addNode(node: AudioNode): void {
    this.source.connect(node);
  }

  removeNode(node: AudioNode): void {
    try {
      this.source.disconnect(node);
    } catch {
      // ignore — Web Audio throws if connection doesn't exist
    }
  }

  dispose(): void {
    if (this._isDisposed) return;
    this._isDisposed = true;
    this.stream?.getTracks().forEach((t) => { t.onended = null; t.stop(); });
    this.ctx.close();
    if (this.input) {
      openInputs.splice(openInputs.indexOf(this.input), 1);
      useInputStore.getState().setActive(openInputs[openInputs.length - 1] ?? null);
    }
  }

  get isDisposed(): boolean {
    return this._isDisposed;
  }
}
