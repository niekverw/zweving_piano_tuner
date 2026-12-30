import React from 'react';
import InfoTip from './InfoTip';

/** What "estimated" means: the one text, wherever the word stands. */
const ESTIMATED_TEXT = 'The app found too few partials (overtones) to measure how stiff the string is, so it used a typical stiffness. That’s normal near the top of the keyboard. The pitch can be off by the ± shown.';

/** The word with its explanation, behind the sign that marks an estimate on a key or at a number. */
const Estimated: React.FC<{ sign?: boolean }> = ({ sign = false }) => (
  <span className="inline-flex h-6 items-center gap-2 whitespace-nowrap">
    {sign && <b aria-hidden="true" className="text-ink">≈</b>}
    Estimated
    <InfoTip text={ESTIMATED_TEXT} label="About estimated pitches" />
  </span>
);

export default Estimated;
