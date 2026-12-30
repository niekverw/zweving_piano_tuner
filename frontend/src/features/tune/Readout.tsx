import React from 'react';
import { signedCents } from '../../utils/cents';
import VerdictIcon from './VerdictIcon';
import { PENDING_WORD, type HeldView } from './verdictHold';

/** States in which there is no number to show, so the words take its room. */
const hasNoNumber = (view: HeldView): boolean => view.cents === null && view.meterCents === null
  && (view.switchToMidi !== null || view.meterMessage !== null);

interface ReadoutProps {
  view: HeldView;
  cents: number | null;
  /** Said on the explanation's line while the verdict has none. */
  instead?: string | null;
  children?: React.ReactNode;
}

/**
 * The cents, the verdict word and its explanation: what is read from 1.5 m. Each has a fixed room, so a change of
 * state moves nothing. `cents` is the number as shown (slowed down to be readable); everything else is the view.
 */
const Readout: React.FC<ReadoutProps> = ({ view, cents, instead, children }) => {
  const wordsOnly = hasNoNumber(view) && !view.pending;
  return (
    <div className="readout flex min-w-0 flex-col">
      {!wordsOnly && (
        <div className="reading-row">
          {cents === null ? <span className="text-reading text-ink-soft" aria-hidden="true">—</span> : (
            <>
              <span
                role="group" aria-label="Live error in cents"
                className={`reading-number whitespace-nowrap tracking-tighter ${view.numberWeak ? 'font-normal text-ink-soft' : 'font-bold'} ${view.estimated ? 'hollow' : ''}`}
                style={{ '--chars': signedCents(cents).length } as React.CSSProperties}
              >
                {signedCents(cents)}
              </span>
              <span className="reading-side flex flex-col justify-center text-sm leading-5 whitespace-nowrap">
                <span className="text-2xl">¢</span>
                {/* "± unknown" takes two lines: beside a large number there is room for one short word. */}
                <span className="whitespace-normal text-lg font-bold">{view.marginText}</span>
                {view.estimated && <span className="tag">Estimated</span>}
              </span>
            </>
          )}
        </div>
      )}
      <div className={`verdict-row ${wordsOnly ? 'verdict-only' : ''}`}>
        {view.icon && <VerdictIcon icon={view.icon} className="size-11" />}
        <span className="min-w-0 text-verdict font-bold text-balance" data-long={view.headline.length > 9 || undefined} aria-hidden="true">{view.headline}</span>
      </div>
      {/* Said once it has held, never the dots in between. */}
      <p role="status" className="sr-only">{view.headline === PENDING_WORD ? '' : view.headline}</p>
      <div className="detail-row">
        <p className="min-w-0 text-sm leading-5">{view.detail ?? instead}</p>
        {children}
      </div>
    </div>
  );
};

export default Readout;
