import { describe, it, expect } from 'vitest';
import { RollingBuffer, rms, stillSounding } from './rollingBuffer';

describe('RollingBuffer', () => {
  it('keeps the newest samples, oldest first, whatever the chunk sizes', () => {
    const b = new RollingBuffer(5);
    b.push([1, 2, 3]);
    expect(Array.from(b.latest())).toEqual([1, 2, 3]);
    b.push([4, 5, 6, 7]);
    expect(b.length).toBe(5);
    expect(Array.from(b.latest())).toEqual([3, 4, 5, 6, 7]);
    expect(Array.from(b.latest(2))).toEqual([6, 7]);
  });
  it('a chunk longer than the buffer replaces it', () => {
    const b = new RollingBuffer(3);
    b.push([1, 2]);
    b.push([9, 8, 7, 6, 5]);
    expect(Array.from(b.latest())).toEqual([7, 6, 5]);
  });
});

describe('stillSounding', () => {
  const tone = (n: number, amp: number) => Array.from({ length: n }, (_, i) => amp * Math.sin(i * 0.3));
  it('is true while the note rings and false once it has been damped', () => {
    expect(stillSounding([...tone(1000, 0.1), ...tone(300, 0.08)], 300)).toBe(true);
    expect(stillSounding([...tone(1000, 0.1), ...tone(300, 0.001)], 300)).toBe(false);
  });
  it('is false for silence and for a level below the floor', () => {
    expect(stillSounding(new Array(500).fill(0), 100)).toBe(false);
    expect(stillSounding(tone(500, 1e-5), 100)).toBe(false);
    expect(rms([])).toBe(0);
  });
});
