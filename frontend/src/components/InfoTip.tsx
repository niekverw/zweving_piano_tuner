import React, { useCallback, useId, useRef, useState } from 'react';
import { useOutsidePress } from '../shared/useOutsidePress';
import InfoMark from './InfoMark';
import { usePlaced } from '../shared/usePlaced';

/**
 * A small (i) that explains something in a sentence or two. Opens on hover, on keyboard focus and on tap or
 * Enter; closes on Escape, on a tap elsewhere and when the pointer leaves. The one place long explanations
 * live, so the screens can show numbers and choices.
 */
export const InfoTip: React.FC<{ text: React.ReactNode; label?: string; className?: string }> = ({ text, label = 'More information', className = '' }) => {
  const [open, setOpen] = useState(false);
  const id = useId();
  const root = useRef<HTMLSpanElement>(null);
  const tip = useRef<HTMLSpanElement>(null);
  // A tap also sends mouseenter and focus, which open the tip before the click arrives. So the click goes by the
  // state at pointer down: a tap opens a closed tip and closes an open one; a mouse click leaves it to the hover.
  const press = useRef<{ mouse: boolean; wasOpen: boolean } | null>(null);
  const onClick = () => {
    const p = press.current;
    press.current = null;
    setOpen(p ? p.mouse || !p.wasOpen : !open);
  };

  usePlaced(open, tip, root);

  const close = useCallback(() => setOpen(false), []);
  useOutsidePress(root, open, close);

  return (
    <span ref={root} className={`relative inline-flex align-middle ${className}`} onMouseEnter={() => setOpen(true)} onMouseLeave={() => setOpen(false)}>
      <button
        type="button"
        aria-label={label}
        aria-expanded={open}
        aria-describedby={open ? id : undefined}
        onPointerDown={(e) => { press.current = { mouse: e.pointerType === 'mouse', wasOpen: open }; }}
        onClick={onClick}
        onFocus={() => setOpen(true)}
        onBlur={() => setOpen(false)}
        onKeyDown={(e) => { if (e.key === 'Escape') setOpen(false); }}
        className="info-button"
      >
        <InfoMark />
      </button>
      {open && (
        <span ref={tip} id={id} role="tooltip" className="surface absolute z-20 w-72 max-w-[80vw] overflow-y-auto px-3 py-2 text-sm font-normal">
          {text}
        </span>
      )}
    </span>
  );
};

export default InfoTip;
