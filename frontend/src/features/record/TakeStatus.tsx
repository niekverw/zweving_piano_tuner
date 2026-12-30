import React, { useRef } from 'react';
import { IconMic, IconNotAllowed, IconTick } from '../../assets/icons';
import type { RecordPage } from './useRecordPage';
import type { TakeIcon } from './takeView';
import { useFocusFallback } from './useFocusFallback';

const ICONS: Record<TakeIcon, React.ReactNode> = {
  tick: <IconTick size={48} className="shrink-0" />,
  no: <IconNotAllowed size={48} className="shrink-0" />,
  mic: <IconMic size={40} className="shrink-0" />,
  recording: <span aria-hidden="true" className="shrink-0 size-6 rounded-full bg-ink" />,
};

/** The state of the take in a word, and a line under it. */
export const TakeWord: React.FC<{ page: RecordPage; className?: string }> = ({ page: { view, notice, uploadError, alert }, className }) => (
  <div role={alert ? 'alert' : 'status'} className={className}>
    <p className="-mt-2 flex min-h-19 items-start gap-3 text-verdict font-bold uppercase">
      {view.icon && <span className="grid h-lh shrink-0 place-items-center">{ICONS[view.icon]}</span>}
      <span className="min-w-0">{view.word}</span>
    </p>
    <p className="text-lg">{notice ?? view.line}</p>
    {uploadError && <p className="text-ink-soft">{uploadError.replace(/\.$/, '')}. The recording is kept: try again, or discard it.</p>}
  </div>
);

/** What can be done with the take and the microphone. */
export const TakeButtons: React.FC<{ page: RecordPage; className: string; children?: React.ReactNode }> = ({ page, className, children }) => {
  const { uploadError, micOn, phase, midi } = page;
  const micButton = useRef<HTMLButtonElement>(null);
  const onFocus = useFocusFallback(micButton);
  return (
    <div className={className} onFocus={onFocus}>
      {/* One button for both, and always the first, so that it keeps its place and the focus. */}
      <button ref={micButton} type="button" className={micOn || uploadError ? 'btn' : 'btn btn-primary gap-2'} onClick={micOn ? page.stopMic : page.startMic}>
        {micOn ? 'Stop mic' : <><IconMic />Start mic</>}
      </button>
      {uploadError && (
        <>
          <button type="button" className="btn btn-primary" onClick={page.retry}>Try again</button>
          <button type="button" className="btn" onClick={page.discard}>Discard</button>
        </>
      )}
      {micOn && phase === 'recording' && <button type="button" className="btn" onClick={page.stopEarly}>Stop early</button>}
      {micOn && midi !== null && (phase === 'recording' || phase === 'listening') && <button type="button" className="btn" onClick={page.cancel}>Cancel</button>}
      {children}
    </div>
  );
};

const TakeStatus: React.FC<{ page: RecordPage }> = ({ page }) => (
  <div className="flex min-w-0 flex-col justify-between gap-3">
    <TakeWord page={page} />
    <TakeButtons page={page} className="flex min-h-10 flex-wrap gap-2" />
  </div>
);

export default TakeStatus;
