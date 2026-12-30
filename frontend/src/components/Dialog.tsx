import React, { useEffect, useId, useRef } from 'react';
import { createPortal } from 'react-dom';

const FOCUSABLE =
  'a[href], button:not([disabled]), input:not([disabled]), select:not([disabled]), textarea:not([disabled]), [tabindex]:not([tabindex="-1"])';

/** The open dialogs, the last one on top: signing in can be asked for over another one. Only the top one takes keys. */
const open: symbol[] = [];

interface DialogProps {
  title: string;
  onClose: () => void;
  children: React.ReactNode;
  /** Ref of the element that should get focus first. Defaults to the first focusable element. */
  initialFocus?: React.RefObject<HTMLElement | null>;
  /** Ignore Escape and backdrop clicks, for example while a request is running. */
  busy?: boolean;
  /** Something was changed and not saved: Escape goes to the Cancel button instead of dropping it, a click outside does nothing. */
  unsaved?: boolean;
  /** `alertdialog` for confirmations of destructive actions. */
  role?: 'dialog' | 'alertdialog';
  /** Optional id of a description element, for screen readers. */
  describedBy?: string;
  maxWidth?: number;
  /** A Close button that stays in sight, for something to read. */
  closeButton?: boolean;
  /** Tabs beside the title, with `closeButton`. The window then keeps one height, so that another tab moves nothing. */
  tabs?: React.ReactNode;
}

/**
 * Accessible modal: labelled by its title, traps Tab inside, closes on Escape, locks page
 * scroll, hides the page from assistive technology, and returns focus to whatever opened it.
 */
const Dialog: React.FC<DialogProps> = ({
  title, onClose, children, initialFocus, busy = false, unsaved = false, role = 'dialog', describedBy, maxWidth = 560, closeButton = false, tabs,
}) => {
  const titleId = useId();
  const panelRef = useRef<HTMLDivElement>(null);
  const onCloseRef = useRef(onClose);
  const busyRef = useRef(busy);
  const unsavedRef = useRef(unsaved);
  useEffect(() => { onCloseRef.current = onClose; busyRef.current = busy; unsavedRef.current = unsaved; });

  useEffect(() => {
    const me = Symbol();
    open.push(me);
    const opener = document.activeElement as HTMLElement | null;
    const panel = panelRef.current;
    const previousOverflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    // Hide the page behind the dialog from assistive technology.
    const root = document.getElementById('root');
    root?.setAttribute('aria-hidden', 'true');
    root?.setAttribute('inert', '');

    const first = initialFocus?.current ?? panel?.querySelector<HTMLElement>(FOCUSABLE) ?? panel;
    // The dialog opens at its top, whatever has the focus.
    first?.focus({ preventScroll: true });

    const onKeyDown = (e: KeyboardEvent) => {
      if (open[open.length - 1] !== me) return;
      if (e.key === 'Escape') {
        e.stopPropagation();
        if (busyRef.current) return;
        if (unsavedRef.current) panel?.querySelector<HTMLElement>('[data-cancel]')?.focus();
        else onCloseRef.current();
        return;
      }
      if (e.key !== 'Tab' || !panel) return;
      const items = [...panel.querySelectorAll<HTMLElement>(FOCUSABLE)].filter((el) => el.tabIndex >= 0 && !el.hidden && el.closest('[hidden]') === null);
      if (items.length === 0) { e.preventDefault(); return; }
      const firstEl = items[0];
      const lastEl = items[items.length - 1];
      if (e.shiftKey && (document.activeElement === firstEl || !panel.contains(document.activeElement))) {
        e.preventDefault();
        lastEl.focus();
      } else if (!e.shiftKey && (document.activeElement === lastEl || !panel.contains(document.activeElement))) {
        e.preventDefault();
        firstEl.focus();
      }
    };
    document.addEventListener('keydown', onKeyDown, true);
    return () => {
      document.removeEventListener('keydown', onKeyDown, true);
      document.body.style.overflow = previousOverflow;
      open.splice(open.indexOf(me), 1);
      if (open.length === 0) {
        root?.removeAttribute('aria-hidden');
        root?.removeAttribute('inert');
      }
      // What opened it can be gone with what was done: then the page has the focus.
      const back = opener && document.contains(opener) ? opener : document.getElementById('main');
      back?.focus({ preventScroll: true });
    };
    // Focus handling runs once per dialog opening.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  return createPortal(
    <div
      className="fixed inset-0 z-dialog bg-page/70 flex items-end justify-center sm:items-center p-0 sm:p-4"
      onMouseDown={(e) => { if (e.target === e.currentTarget && !busy && !unsaved) onClose(); }}
    >
      <div
        ref={panelRef}
        role={role}
        aria-modal="true"
        aria-labelledby={titleId}
        aria-describedby={describedBy}
        tabIndex={-1}
        className={`surface rounded-card! w-full max-h-[92dvh] ${tabs ? 'h-[92dvh]' : ''} safe-bottom overflow-y-auto px-5 py-4`}
        style={{ maxWidth }}
      >
        {closeButton ? (
          <div className="sticky -top-4 z-10 -mx-5 -mt-4 mb-3 flex items-center justify-between gap-4 border-b bg-page px-5 py-2">
            {/* On a phone the tabs say enough. */}
            <h2 id={titleId} className={`text-lg ${tabs ? 'max-sm:sr-only' : ''}`}>{title}</h2>
            {tabs}
            <button type="button" className="btn" onClick={onClose}>Close</button>
          </div>
        ) : <h2 id={titleId} className="text-lg mb-3">{title}</h2>}
        {children}
      </div>
    </div>,
    document.body,
  );
};

export default Dialog;
