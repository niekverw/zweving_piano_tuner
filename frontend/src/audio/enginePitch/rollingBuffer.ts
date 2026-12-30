/** The most recent `capacity` samples of a stream, for measuring the last seconds of a note. */
export class RollingBuffer {
  private readonly data: Float32Array;
  private head = 0;      // next write position
  private filled = 0;

  constructor(readonly capacity: number) {
    this.data = new Float32Array(capacity);
  }

  get length(): number {
    return this.filled;
  }

  push(chunk: ArrayLike<number>): void {
    const n = chunk.length;
    if (n >= this.capacity) {
      for (let i = 0; i < this.capacity; i++) this.data[i] = chunk[n - this.capacity + i];
      this.head = 0;
      this.filled = this.capacity;
      return;
    }
    for (let i = 0; i < n; i++) {
      this.data[this.head] = chunk[i];
      this.head = (this.head + 1) % this.capacity;
    }
    this.filled = Math.min(this.capacity, this.filled + n);
  }

  clear(): void {
    this.head = 0;
    this.filled = 0;
  }

  /** The newest min(count, length) samples, oldest first, as a new array. */
  latest(count: number = this.capacity): Float32Array {
    const n = Math.min(count, this.filled);
    const out = new Float32Array(n);
    let pos = (this.head - n + this.capacity) % this.capacity;
    for (let i = 0; i < n; i++) {
      out[i] = this.data[pos];
      pos = (pos + 1) % this.capacity;
    }
    return out;
  }
}

/** Root-mean-square of a block of samples. */
export function rms(x: ArrayLike<number>): number {
  if (x.length === 0) return 0;
  let s = 0;
  for (let i = 0; i < x.length; i++) s += x[i] * x[i];
  return Math.sqrt(s / x.length);
}

/**
 * Whether the newest part of the audio is still sounding: its level is at least `fraction` of the level of the
 * whole block and above `floor`. After a note is damped the buffer still holds it for seconds; this stops the
 * meter from reading a note that has ended.
 */
export function stillSounding(block: ArrayLike<number>, recentSamples: number, fraction = 0.05, floor = 1e-4): boolean {
  const recent = rms(Array.prototype.slice.call(block, Math.max(0, block.length - recentSamples)));
  return recent >= floor && recent >= fraction * rms(block);
}
