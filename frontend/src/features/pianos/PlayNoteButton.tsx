import React from 'react';
import { useSessionStore } from '../../stores/session';
import { useRecordingPlayback } from '../../audio/useRecordingPlayback';
import { IconPlay, IconStop } from '../../assets/icons';
import { midiToNoteName } from '../../utils/midi';

/** Plays the selected note's recording, or stops it: an icon at the end of the keyboard's row. The title says why when there is nothing to play. */
const PlayNoteButton: React.FC<{ style?: React.CSSProperties }> = ({ style }) => {
  const midi = useSessionStore((s) => s.selectedMidi);
  const recorded = useSessionStore((s) => midi !== null && (s.keyStatuses[midi] !== undefined || s.recordingVersions[midi] !== undefined));
  const { isPlaying, play, stop } = useRecordingPlayback();
  const name = midi === null ? '' : midiToNoteName(midi);
  const why = midi === null ? 'Choose a key first' : recorded ? undefined : `${name} hasn’t been recorded yet`;

  return (
    <button
      type="button"
      className="btn w-12 shrink-0 px-0!"
      style={style}
      disabled={!isPlaying && why !== undefined}
      title={isPlaying ? 'Stop' : why ?? `Play ${name}`}
      onClick={() => { if (isPlaying) stop(); else if (midi !== null) void play(midi); }}
    >
      {isPlaying ? <IconStop /> : <IconPlay />}
      <span className="sr-only">{isPlaying ? 'Stop' : `Play ${name}`.trim()}</span>
    </button>
  );
};

export default PlayNoteButton;
