import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { render, screen, fireEvent } from '@testing-library/react';
import { MemoryRouter } from 'react-router';
import { installFakeAudio, stubSuspendedContext, type FakeAudio } from '../../test/fakeAudio';
import { useSessionStore } from '../../stores/session';
import TunePage from './TunePage';
import { session } from '../../test/factories';

let audio: FakeAudio;
beforeEach(() => {
  audio = installFakeAudio();
  useSessionStore.getState().setCurrentSession(session({ single_string_max: 28, double_string_max: 44 }));
  useSessionStore.setState({ tuningMarksState: 'ready' });
});
afterEach(() => { audio.restore(); vi.restoreAllMocks(); });

describe('Tune when the browser keeps the audio suspended', () => {
  it('says why it hears nothing and offers Start mic, which tries again', async () => {
    vi.spyOn(globalThis, 'fetch').mockRejectedValue(new Error('no server in this test'));
    stubSuspendedContext();
    render(<MemoryRouter><TunePage /></MemoryRouter>);

    expect(await screen.findByRole('alert')).toHaveTextContent(/didn’t start listening.*Press Start mic again/);
    const before = audio.getUserMedia.mock.calls.length;
    fireEvent.click(screen.getByRole('button', { name: 'Start mic' }));
    await vi.waitFor(() => expect(audio.getUserMedia.mock.calls.length).toBe(before + 1));
  });
});
