import { describe, it, expect } from 'vitest';
import { describeFailure, plainFailure } from './failure';
import { ApiError } from './client';

describe('describeFailure', () => {
  it('keeps raw server text out of the title and hint of a 500', () => {
    const f = describeFailure(new ApiError(500, 'Database is down'), 'Could not load your pianos.', () => {});
    expect(f.title).toBe('Could not load your pianos.');
    expect(f.hint).not.toMatch(/Database is down/);
    expect(f.detail).toBe('Database is down');
    expect(f.retry).not.toBeNull();
  });

  it('explains an unreachable server and offers a retry', () => {
    const f = describeFailure(new ApiError(0, 'Cannot reach the server.'), 'The piano couldn’t be saved.', () => {});
    expect(f.hint).toMatch(/Check your connection/);
    expect(f.retry).not.toBeNull();
  });

  it('does not offer a retry for a missing piano or a rejected input', () => {
    expect(describeFailure(new ApiError(404, 'Not found.'), 'x', () => {}).retry).toBeNull();
    const f = describeFailure(new ApiError(409, 'This algorithm is already running'), 'x', () => {});
    expect(f.retry).toBeNull();
    expect(f.hint).toBe('This algorithm is already running');
  });

  it('plainFailure uses the message as the title only', () => {
    expect(plainFailure('Hi')).toEqual({ title: 'Hi', hint: null, detail: null, retry: null });
  });
});
