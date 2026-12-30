import React, { useCallback, useEffect, useId, useRef, useState } from 'react';
import { useOutsidePress } from '../shared/useOutsidePress';
import { IconMore } from '../assets/icons';
import { usePlaced } from '../shared/usePlaced';

export interface MenuItem {
  label: string;
  onSelect: () => void;
  /** A line above it: what follows takes something away. */
  apart?: boolean;
  /** One choice out of the list, and whether it is the one in use. */
  checked?: boolean;
}

/** The line above an item that stands apart, in this menu and in the phone's sheet. */
export const Apart: React.FC = () => <li role="separator" className="my-1 border-t" />;

interface MenuProps {
  /** Accessible name of the button, e.g. "Actions for Demo grand". */
  label: string;
  items: MenuItem[];
  /** What the button shows; three dots when left out. */
  trigger?: React.ReactNode;
  /** The edge of the button the list lines up with. */
  align?: 'left' | 'right';
  /** Classes instead of those of an ordinary button, and for the list. */
  triggerClass?: string;
  listClass?: string;
}

/** A button that opens a short list of actions under it, or above it where there is no room. The button is always visible, never hover-only. */
const Menu: React.FC<MenuProps> = ({ label, items, trigger, align = 'right', triggerClass, listClass = '' }) => {
  const [open, setOpen] = useState(false);
  const rootRef = useRef<HTMLDivElement>(null);
  const buttonRef = useRef<HTMLButtonElement>(null);
  const listRef = useRef<HTMLUListElement>(null);
  const menuId = useId();
  const close = useCallback(() => setOpen(false), []);
  useOutsidePress(rootRef, open, close);

  usePlaced(open, listRef, rootRef, { align });

  useEffect(() => {
    if (!open) return;
    const list = rootRef.current;
    (list?.querySelector<HTMLElement>('[aria-checked="true"]') ?? list?.querySelector<HTMLElement>('[role="menuitem"]'))?.focus();
  }, [open]);

  const onKeyDown = (e: React.KeyboardEvent) => {
    if (e.key === 'Escape' && open) {
      e.stopPropagation();
      setOpen(false);
      buttonRef.current?.focus();
      return;
    }
    if (!open || (e.key !== 'ArrowDown' && e.key !== 'ArrowUp')) return;
    e.preventDefault();
    const els = [...(rootRef.current?.querySelectorAll<HTMLElement>('[role^="menuitem"]') ?? [])];
    const i = els.indexOf(document.activeElement as HTMLElement);
    const next = e.key === 'ArrowDown' ? (i + 1) % els.length : (i - 1 + els.length) % els.length;
    els[next]?.focus();
  };

  return (
    <div ref={rootRef} className="relative min-w-0" onKeyDown={onKeyDown}>
      <button
        ref={buttonRef}
        type="button"
        className={triggerClass ?? (trigger ? 'btn btn-quiet max-w-full px-2!' : 'btn w-12 px-0!')}
        aria-label={label}
        aria-haspopup="menu"
        aria-expanded={open}
        aria-controls={open ? menuId : undefined}
        onClick={() => setOpen((v) => !v)}
      >
        {trigger ?? <IconMore size={20} />}
      </button>
      {open && (
        <ul
          ref={listRef}
          id={menuId}
          role="menu"
          aria-label={label}
          className={`surface absolute z-20 min-w-55 overflow-y-auto ${listClass}`}
        >
          {items.map((item) => (
            <React.Fragment key={item.label}>
            {item.apart && <Apart />}
            <li role="none">
              <button
                type="button"
                role={item.checked === undefined ? 'menuitem' : 'menuitemradio'}
                aria-checked={item.checked}
                className="w-full text-left px-4 min-h-target hover:bg-wash"
                // The focus goes back to the button first, so a dialog opened by the item returns it there.
                onClick={() => { setOpen(false); buttonRef.current?.focus(); item.onSelect(); }}
              >
                {item.label}
              </button>
            </li>
            </React.Fragment>
          ))}
        </ul>
      )}
    </div>
  );
};

export default Menu;
