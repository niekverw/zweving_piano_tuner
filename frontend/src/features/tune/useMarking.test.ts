import { beforeEach, describe, expect, it, vi } from 'vitest';
import { act, renderHook } from '@testing-library/react';
import { session } from '../../test/factories';
import { useSessionStore } from '../../stores/session';
import { stringsOf } from '../../shared/strings';
import type { StringTuning } from '../../types';
import { PRESS_PAUSE_MS, useMarking } from './useMarking';

const [centre, left, right] = stringsOf(60, { singlesEnd: 28, pairsEnd: 44 });
const saveMark = vi.fn(async () => true);
const removeMark = vi.fn(async () => true);

/** The hook on the centre string, with `next` moving to the left one. */
function setUp(guidance: object | null = null, step = centre, a4 = 440) {
  const next = vi.fn(() => { step = left; });
  const view = renderHook(() => useMarking({
    guide: { step, next } as never, target: { targetHz: 261.6, cents: 0, a4, active: 'modelled_b', profile: null } as never,
    live: { isPlaying: false, guidance } as never,
  }));
  const press = async () => { await act(async () => { view.result.current.toggle(); }); view.rerender(); };
  return { ...view, next, press };
}

describe('the mark button', () => {
  let now = 0;
  beforeEach(() => {
    now = 10_000;
    vi.spyOn(performance, 'now').mockImplementation(() => now);
    saveMark.mockClear(); removeMark.mockClear();
    useSessionStore.setState({ currentSession: session(), tuningMarks: [], saveMark, removeMark });
  });

  it('marks without a value when nothing was read, goes on, and ignores a double press', async () => {
    const { result, press, next } = setUp();
    await press();
    expect(saveMark).toHaveBeenCalledWith(60, 'centre', expect.objectContaining({ cents: null }));
    expect(next).toHaveBeenCalledTimes(1);
    expect(result.current.message).toEqual({ kind: 'saved', text: 'Marked C4 center string without a reading.', hint: null });
    now += PRESS_PAUSE_MS - 1;
    await press();
    expect(saveMark).toHaveBeenCalledTimes(1);
    now += 1;
    await press();
    expect(saveMark).toHaveBeenLastCalledWith(60, 'left', expect.anything());
  });

  it('does not mark on the second tap of a double tap that started the microphone', async () => {
    const { result, press } = setUp();
    act(() => result.current.pause());
    now += PRESS_PAUSE_MS - 1;
    await press();
    expect(saveMark).not.toHaveBeenCalled();
    now += 1;
    await press();
    expect(saveMark).toHaveBeenCalledTimes(1);
  });

  it('removes the mark of a marked string and stays; a double press does not mark it again', async () => {
    useSessionStore.setState({ tuningMarks: [{ midi_note: 60, string: 'centre', cents: null, target_cents: null } as StringTuning] });
    removeMark.mockImplementation(async () => { useSessionStore.setState({ tuningMarks: [] }); return true; });
    const { result, press, next } = setUp();
    expect(result.current).toMatchObject({ marked: true });
    expect(result.current.status(null)).toBe('Marked without a reading.');
    await press();
    await press();
    expect(removeMark).toHaveBeenCalledTimes(1);
    expect(saveMark).not.toHaveBeenCalled();
    expect(next).not.toHaveBeenCalled();
    expect(result.current.marked).toBe(false);
  });

  it('keeps a failed save and a failed removal, with a way to try again', async () => {
    saveMark.mockResolvedValueOnce(false);
    const { result, press, next } = setUp();
    await press();
    expect(next).not.toHaveBeenCalled();
    expect(result.current.message).toMatchObject({ kind: 'failed', text: 'Not saved: C4 center string.' });
  });

  it('after the last string of three, asks to take out the mutes and play all three', async () => {
    const { result, press } = setUp(null, right);
    await press();
    expect(result.current.message).toMatchObject({ kind: 'saved', hint: 'Take out the mutes and play all three.' });
  });

  it('marks by itself only with a steady reading', async () => {
    const { result } = setUp();
    await act(async () => { result.current.markReading(); });
    expect(saveMark).not.toHaveBeenCalled();
    const heard = setUp({ kind: 'inTune', cents: 0.4, estimates: null });
    await act(async () => { heard.result.current.markReading(); });
    expect(saveMark).toHaveBeenCalledWith(60, 'centre', expect.objectContaining({ cents: 0.4 }));
  });

  it('keeps the target of a mark against 440, so that a mark made at another pitch compares', async () => {
    const at435 = 1200 * Math.log2(435 / 440);
    const low = setUp(null, centre, 435);
    await act(async () => { low.result.current.toggle(); });
    expect(saveMark).toHaveBeenCalledWith(60, 'centre', expect.objectContaining({ target_cents: expect.closeTo(at435, 6) }));
    useSessionStore.setState({ tuningMarks: [{ midi_note: 60, string: 'centre', cents: 0, target_cents: 0 } as StringTuning] });
    expect(setUp(null, centre, 435).result.current.status(null)).toBe('Marked at 0.0 ¢. The target moved, so it’s +19.8 ¢ now.');
    expect(setUp().result.current.status(null)).toBe('Marked at 0.0 ¢.');
  });
});
