import React from 'react';
import { midiToNoteName } from '../../utils/midi';
import { useShortcuts } from '../../shared/shortcuts';
import { usePianoDialog } from '../../stores/pianoDialog';
import { useSessionStore } from '../../stores/session';
import { IconMic, IconStartOver } from '../../assets/icons';
import type { useMarking } from './useMarking';
import type { Mic } from './MicControls';

interface GuideBarProps {
  /** How this string is marked, or what the button would save. */
  status: string | null;
  onBack: () => void;
  onNext: () => void;
  marking: ReturnType<typeof useMarking>;
  /** Where the guided order was left, while another key is chosen. */
  continueMidi: number | null;
  onContinue: () => void;
  /** Every string of the piano is marked: there is no next one. */
  finished: boolean;
  /** On a phone: the buttons and the line under them each have their own place, and the main button first starts the microphone. */
  mic?: Mic;
}

/** Asks whether to unmark every string. Its place is kept while there is nothing to unmark. */
const UnmarkAll: React.FC = () => {
  const piano = useSessionStore((s) => s.currentSession);
  const marked = useSessionStore((s) => (s.tuningMarksState === 'ready' ? s.tuningMarks.length : 0));
  const show = usePianoDialog((s) => s.show);
  return (
    <div className="flex h-11 w-10 shrink-0 items-center self-end">
      {piano && marked > 0 && (
        <button type="button" className="btn w-full min-w-0 p-0 after:-inset-x-[5.5px]!" aria-label="Unmark all strings" title="Unmark all strings" onClick={() => show({ kind: 'unmark', piano, marked })}><IconStartOver size={20} /></button>
      )}
    </div>
  );
};

/** Back, the one mark button and Next, and under them what happened to the last mark, or how this string stands. */
const GuideBar: React.FC<GuideBarProps> = ({ status, onBack, onNext, marking, continueMidi, onContinue, finished, mic }) => {
  const { message, marked, toggle, pause } = marking;
  useShortcuts({ b: onBack, n: onNext, m: toggle });
  const hint = message?.kind === 'saved' ? message.hint : null;
  const startMic = mic && !mic.isRunning && !marked;
  return (
    <div className={mic ? 'contents' : 'mt-auto flex flex-col gap-1'}>
      <div className={mic ? 'phone-buttons' : 'grid grid-cols-[auto_1fr_auto] gap-2 whitespace-nowrap'}>
        <button type="button" className="btn btn-lg px-3" onClick={onBack} aria-keyshortcuts="b">Back <kbd aria-hidden="true">B</kbd></button>
        {/* One place and size for both, so that marking moves nothing. A held key presses once. */}
        {/* Off while the mic opens: a tap meant for Start mic must not land on Mark tuned. */}
        <button type="button" disabled={startMic && mic.isStarting} className={`btn btn-lg px-1 ${marked ? '' : 'btn-primary'}`} onClick={startMic ? () => { void mic.start().then(pause); } : toggle} aria-keyshortcuts="m"
          onKeyDown={(e) => { if (e.repeat) e.preventDefault(); }}>
          {startMic ? <><IconMic />{mic.isStarting ? 'Starting…' : 'Start mic'}</> : <>{marked ? 'Unmark' : 'Mark tuned'} <kbd aria-hidden="true">M</kbd></>}
        </button>
        <button type="button" className="btn btn-lg px-3" onClick={onNext} aria-keyshortcuts="n">Next <kbd aria-hidden="true">N</kbd></button>
      </div>
      <div className={`flex min-h-11 items-center gap-2 text-sm ${mic ? 'phone-status' : ''}`}>
        {/* The buttons go under the text when they would leave it too little width. */}
        <div className="flex min-w-0 flex-1 flex-wrap items-center gap-x-2 gap-y-1 self-stretch">
          <div className={`flex-[1_1_7rem] self-start ${hint ? 'leading-4' : ''}`}>
            {mic?.error && <p role="alert" className="font-semibold">{mic.error}</p>}
            {/* Only what a press led to is announced: the reading changes all the time. */}
            <p aria-live="polite" className="inline font-semibold">{message?.text ?? (finished ? 'Every string is tuned.' : null)}</p>
            {/* Runs on after it: the two take up to three lines, and the row has the height for no more. */}
            {hint && <>{' '}<p className="inline">{hint}</p></>}
            {/* Last: it comes and goes, and moves nothing there. */}
            {!message && <p>{status}</p>}
          </div>
          {(message?.kind === 'failed' || continueMidi !== null) && <div className="mb-0.5 ml-auto flex gap-2">
            {message?.kind === 'failed' && <button type="button" className="btn" onClick={message.retry}>Try again</button>}
            {continueMidi !== null && (
              // In two lines: the text beside it needs the width.
              <button type="button" className="btn w-min whitespace-normal px-2 leading-4" onClick={onContinue}><span>Continue <span className="whitespace-nowrap">at {midiToNoteName(continueMidi)}</span></span></button>
            )}
          </div>}
        </div>
        <UnmarkAll />
      </div>
    </div>
  );
};

export default GuideBar;
