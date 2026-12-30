import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { renderHook } from '@testing-library/react';
import { FOLLOW_MS, useGuideOptions } from './useGuideOptions';
import { AUTO_MARK_MS } from '../../stores/settings';
import { useSettings, DEFAULT_SETTINGS } from '../../stores/settings';
import { useSessionStore } from '../../stores/session';
import type { HeldView } from './verdictHold';
import { session } from '../../test/factories';
import { stringsOf } from '../../shared/strings';

const [alone, unison] = stringsOf(60, { singlesEnd: 28, pairsEnd: 44 });
const inTune = { step: alone, field: 'inTune', pending: false, headline: 'IN TUNE', turn: null, estimated: false, cents: 0.8, switchToMidi: null } as HeldView;
const view = (over: Partial<HeldView>) => ({ ...inTune, ...over });

describe('the guide options', () => {
  const mark = vi.fn();
  const show = (first: HeldView, extra = {}) => renderHook(
    function useUnderTest(v: HeldView) { useGuideOptions({ view: v, stringKey: '60:centre', engine: null, playback: false, paused: false, marked: false, mark, setDeaf: vi.fn(), ...extra }); },
    { initialProps: first },
  );

  beforeEach(() => {
    vi.useFakeTimers();
    mark.mockReset();
    useSettings.setState({ ...DEFAULT_SETTINGS });
    useSessionStore.setState({ currentSession: session(), selectedMidi: 60 });
  });
  afterEach(() => vi.useRealTimers());

  it('do nothing until switched on', () => {
    show(view({ switchToMidi: 59 }));
    show(inTune);
    vi.advanceTimersByTime(AUTO_MARK_MS + FOLLOW_MS);
    expect(mark).not.toHaveBeenCalled();
    expect(useSessionStore.getState().selectedMidi).toBe(60);
  });

  it('mark by itself only after an unbroken IN TUNE, never an estimate, a unison or a marked string', () => {
    useSettings.setState({ tuneAutoMark: true });
    const { rerender } = show(inTune);
    vi.advanceTimersByTime(AUTO_MARK_MS - 100);
    rerender(view({ pending: true }));
    rerender(inTune);
    vi.advanceTimersByTime(AUTO_MARK_MS - 100);
    expect(mark).not.toHaveBeenCalled();
    vi.advanceTimersByTime(100);
    expect(mark).toHaveBeenCalledTimes(1);

    mark.mockReset();
    show(view({ estimated: true }));
    show(view({ cents: 1.8 }));
    show(view({ step: unison }));
    show(inTune, { marked: true });
    show(inTune, { playback: true });
    vi.advanceTimersByTime(AUTO_MARK_MS);
    expect(mark).not.toHaveBeenCalled();
  });

  it('follow another key only once it lasted', () => {
    useSettings.setState({ tuneFollowKey: true });
    const { rerender } = show(view({ switchToMidi: 59 }));
    vi.advanceTimersByTime(FOLLOW_MS - 100);
    rerender(view({ switchToMidi: null }));
    vi.advanceTimersByTime(FOLLOW_MS);
    expect(useSessionStore.getState().selectedMidi).toBe(60);
    rerender(view({ switchToMidi: 59 }));
    vi.advanceTimersByTime(FOLLOW_MS);
    expect(useSessionStore.getState().selectedMidi).toBe(59);
  });
});
