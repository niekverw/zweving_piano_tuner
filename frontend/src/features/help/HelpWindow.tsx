import React, { useId, useRef } from 'react';
import Dialog from '../../components/Dialog';
import About from './About';
import { tabAfterKey } from '../../shared/tabKeys';
import { HELP_TABS, useHelp, type HelpTab } from '../../shared/useHelp';

const NAMES: Record<HelpTab, string> = { guide: 'While you tune', about: 'About' };

/** Help for every page: the guide and what the app is. Opens over the page, so the note and the microphone stay as they are. `Guide` is the guide of Tune, handed in by the app. */
const HelpWindow: React.FC<{ open: HelpTab; Guide: React.FC }> = ({ open, Guide }) => {
  const { show, close } = useHelp();
  const id = useId();
  const buttons = useRef<Partial<Record<HelpTab, HTMLButtonElement | null>>>({});
  const panel = useRef<HTMLDivElement>(null);
  const first = useRef<HTMLButtonElement>(null);

  const go = (tab: HelpTab) => {
    show(tab);
    // Another text starts at its top.
    if (tab !== open) panel.current?.closest('[role="dialog"]')?.scrollTo?.({ top: 0 });
  };
  const onKeyDown = (e: React.KeyboardEvent) => {
    const tab = tabAfterKey(e.key, HELP_TABS, open);
    if (!tab) return;
    e.preventDefault();
    go(tab);
    buttons.current[tab]?.focus({ preventScroll: true });
  };

  const tabs = (
    <div role="tablist" aria-label="Help" onKeyDown={onKeyDown} className="seg">
      {HELP_TABS.map((tab) => (
        <button
          key={tab} type="button" role="tab" id={`${id}-${tab}`} aria-selected={tab === open} aria-controls={`${id}-panel`} tabIndex={tab === open ? 0 : -1}
          ref={(el) => { buttons.current[tab] = el; if (tab === open) first.current = el; }}
          onClick={() => go(tab)} className="seg-option"
        >
          {NAMES[tab]}
        </button>
      ))}
    </div>
  );

  return (
    <Dialog title="Help" onClose={close} initialFocus={first} maxWidth={1040} closeButton tabs={tabs}>
      <div ref={panel} role="tabpanel" id={`${id}-panel`} aria-labelledby={`${id}-${open}`} tabIndex={0} className="scroll-mt-20 rounded-control outline-offset-4">
        {open === 'guide' ? <Guide /> : <About />}
      </div>
    </Dialog>
  );
};

export default HelpWindow;
