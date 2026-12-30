import React, { useCallback, useEffect, useId, useRef, useState } from 'react';
import { useOutsidePress } from '../shared/useOutsidePress';
import InfoMark from './InfoMark';
import { usePlaced } from '../shared/usePlaced';

interface PopoverProps {
  /** Accessible name of the button and of the panel. */
  label: string;
  /** What the button shows; the (i) when left out. */
  trigger?: React.ReactNode;
  children: React.ReactNode;
  /** Classes for the width of the panel. */
  width?: string;
  onOpenChange?: (open: boolean) => void;
}

/**
 * A button that opens a small panel with text and controls, under it where there is room; the page stays usable. Closes with Escape, with a
 * press elsewhere and when the focus goes elsewhere. A short explanation without controls is an InfoTip.
 */
const Popover: React.FC<PopoverProps> = ({ label, trigger, children, width = 'w-96', onOpenChange }) => {
  const [open, setOpen] = useState(false);
  const id = useId();
  const root = useRef<HTMLSpanElement>(null);
  const button = useRef<HTMLButtonElement>(null);
  const panel = useRef<HTMLDivElement>(null);
  const change = useCallback((next: boolean) => { setOpen(next); onOpenChange?.(next); }, [onOpenChange]);
  const close = useCallback(() => change(false), [change]);
  useOutsidePress(root, open, close);

  usePlaced(open, panel, root);
  useEffect(() => { if (open) panel.current?.focus({ preventScroll: true }); }, [open]);
  // A pressed button can go away with what it did ("Use for tuning" becomes words): the focus stays in the panel.
  useEffect(() => { if (open && document.activeElement === document.body) panel.current?.focus({ preventScroll: true }); });

  return (
    <span
      ref={root}
      className="relative inline-flex"
      onKeyDown={(e) => { if (e.key === 'Escape' && open) { e.stopPropagation(); close(); button.current?.focus(); } }}
      onBlur={(e) => { if (open && e.relatedTarget && !e.currentTarget.contains(e.relatedTarget)) close(); }}
    >
      <button ref={button} type="button" className={trigger ? 'btn' : 'info-button'} aria-label={trigger ? undefined : label}
        aria-haspopup="dialog" aria-expanded={open} aria-controls={open ? id : undefined} onClick={() => change(!open)}>
        {trigger ?? <InfoMark />}
      </button>
      {open && (
        <div ref={panel} id={id} role="dialog" aria-label={label} tabIndex={-1}
          className={`surface absolute z-20 ${width} max-w-[calc(100vw-16px)] overflow-y-auto p-4 flex flex-col gap-3 text-base font-normal outline-none`}>
          {children}
        </div>
      )}
    </span>
  );
};

export default Popover;
