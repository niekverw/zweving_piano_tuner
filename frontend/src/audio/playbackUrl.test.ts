import { describe, it, expect } from 'vitest';
import { getRecordingWavUrl } from '../api/client';
import { useSessionStore } from '../stores/session';

describe('recording URL version', () => {
  it('is the same when nothing changed and different after a new take', () => {
    const a = getRecordingWavUrl(3, 60, '2026-01-01T10:00:00');
    expect(getRecordingWavUrl(3, 60, '2026-01-01T10:00:00')).toBe(a);
    expect(getRecordingWavUrl(3, 60, '2026-01-01T10:05:00')).not.toBe(a);
  });

  it('the store keeps one version per note and a new take replaces it at once', () => {
    useSessionStore.setState({ recordingVersions: {} });
    useSessionStore.getState().recordingSaved(60, 'v1');
    useSessionStore.getState().recordingSaved(61, 'w1');
    useSessionStore.getState().recordingSaved(60, 'v2');
    expect(useSessionStore.getState().recordingVersions).toEqual({ 60: 'v2', 61: 'w1' });
  });
});
