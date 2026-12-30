import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen, fireEvent } from '@testing-library/react';
import { useSessionStore } from '../../stores/session';
import PlayNoteButton from './PlayNoteButton';

const playback = vi.hoisted(() => ({ isPlaying: false, play: vi.fn(), stop: vi.fn() }));
vi.mock('../../audio/useRecordingPlayback', () => ({ useRecordingPlayback: () => playback }));

describe('PlayNoteButton', () => {
  beforeEach(() => {
    playback.isPlaying = false;
    playback.play.mockClear();
    playback.stop.mockClear();
    useSessionStore.setState({ selectedMidi: 57, keyStatuses: { 57: 'done' }, recordingVersions: {} });
  });

  it('plays the selected note', () => {
    render(<PlayNoteButton />);
    fireEvent.click(screen.getByRole('button', { name: 'Play A3' }));
    expect(playback.play).toHaveBeenCalledWith(57);
  });

  it('stops while playing', () => {
    playback.isPlaying = true;
    render(<PlayNoteButton />);
    fireEvent.click(screen.getByRole('button', { name: 'Stop' }));
    expect(playback.stop).toHaveBeenCalled();
  });

  it('is disabled, with the reason, for a note without a recording', () => {
    useSessionStore.setState({ keyStatuses: {} });
    render(<PlayNoteButton />);
    const button = screen.getByRole('button', { name: 'Play A3' });
    expect(button).toBeDisabled();
    expect(button).toHaveAttribute('title', 'A3 hasn’t been recorded yet');
  });
});
