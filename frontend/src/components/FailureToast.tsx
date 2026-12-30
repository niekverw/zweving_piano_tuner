import React from 'react';
import { createPortal } from 'react-dom';
import { useSessionStore } from '../stores/session';
import { useAccount } from '../stores/account';
import { Block } from './Block';

/**
 * The one place failures are shown: what failed, what to do about it, Try again when trying again can
 * help, and the server's own wording only behind "Technical detail".
 */
const FailureToast: React.FC = () => {
  const failure = useSessionStore((s) => s.failure);
  const dismiss = useSessionStore((s) => s.dismissFailure);
  // While somebody is asked to sign in, that question says it; the failure and its Try again come after it.
  const asking = useAccount((s) => s.dialog !== null);
  if (!failure || asking) return null;
  const { title, hint, detail, retry } = failure;
  // Rendered outside #root so it stays reachable while a dialog hides the page.
  return createPortal(
    <div className="fixed inset-x-0 bottom-0 z-toast flex justify-center px-3 pt-3 safe-bottom pointer-events-none">
      <div role="alert" className="pointer-events-auto w-full max-w-2xl">
        <Block
          title={title}
          failed
          heading="p"
          className="bg-page"
          actions={(
            <>
              {retry && <button type="button" className="btn btn-primary" onClick={() => { dismiss(); retry(); }}>Try again</button>}
              <button type="button" className="btn" onClick={dismiss} aria-label="Dismiss this message">Dismiss</button>
            </>
          )}
        >
          {hint && <p>{hint}</p>}
          {detail && (
            <details className="mt-1 text-sm">
              <summary className="py-3 cursor-pointer">Technical detail</summary>
              <p className="tabular-nums break-words">{detail}</p>
            </details>
          )}
        </Block>
      </div>
    </div>,
    document.body,
  );
};

export default FailureToast;
