import { describe, it, expect } from 'vitest';
import { classifyMicError, requestMicStream } from './mic';

const named = (name: string) => Object.assign(new Error('x'), { name });

describe('classifyMicError', () => {
  it.each([
    ['NotAllowedError', 'blocked'],
    ['NotFoundError', 'no-device'],
    ['NotReadableError', 'busy'],
    ['TypeError', 'insecure'],
    ['Whatever', 'unknown'],
  ])('%s -> %s', (name, kind) => {
    expect(classifyMicError(named(name)).kind).toBe(kind);
  });
});

describe('requestMicStream', () => {
  it('rejects with an insecure error when mediaDevices is missing', async () => {
    const prev = Object.getOwnPropertyDescriptor(navigator, 'mediaDevices');
    Object.defineProperty(navigator, 'mediaDevices', { value: undefined, configurable: true });
    await expect(requestMicStream({})).rejects.toMatchObject({ kind: 'insecure' });
    if (prev) Object.defineProperty(navigator, 'mediaDevices', prev);
  });
});
