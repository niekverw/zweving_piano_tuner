import React from 'react';

export interface Mic {
  isRunning: boolean;
  isStarting?: boolean;
  start: () => Promise<void>;
  stop: () => void;
  error: string | null;
}

/** The button that starts and stops the microphone. That it is on is also in the header, and spoken here. */
const MicControls: React.FC<Mic & { disabled?: boolean }> = ({ isRunning, start, stop, disabled = false }) => (
  <>
    <span role="status" className="sr-only">{isRunning ? 'Microphone on' : 'Microphone off'}</span>
    <button type="button" onClick={isRunning ? stop : start} disabled={disabled} className="btn">
      {isRunning ? 'Stop mic' : 'Start mic'}
    </button>
  </>
);

export default MicControls;
