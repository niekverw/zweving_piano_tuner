import { useLayoutEffect, useRef, type RefObject } from 'react';

/** Kept free between a panel and the edge of what it is in. */
const EDGE = 8;
/** Less than this above and below the button, and the panel lies over it instead. */
const LEAST = 240;

interface Placing {
  /** The edge of the button the panel lines up with, where there is room. */
  align?: 'left' | 'right';
  /** Between the button and the panel. */
  gap?: number;
}

function layoutPosition(el: HTMLElement): { x: number; y: number } {
  let x = 0, y = 0;
  for (let at: HTMLElement | null = el; at; at = at.offsetParent as HTMLElement | null) { x += at.offsetLeft; y += at.offsetTop; }
  return { x, y };
}

/** What the panel must stay inside: the window without the notch, or less when it is in something that scrolls (a dialog, a drawer). */
function bounds(el: HTMLElement) {
  const style = getComputedStyle(document.documentElement);
  const inset = (side: string) => parseFloat(style.getPropertyValue(`--safe-${side}`)) || 0;
  const box = {
    top: inset('top'), left: inset('left'),
    right: document.documentElement.clientWidth - inset('right'), bottom: window.innerHeight - inset('bottom'),
  };
  for (let at = el.parentElement; at && at !== document.body && at !== document.documentElement; at = at.parentElement) {
    if (!/(auto|scroll)/.test(getComputedStyle(at).overflowY)) continue;
    const r = at.getBoundingClientRect();
    return { top: Math.max(box.top, r.top), left: Math.max(box.left, r.left), right: Math.min(box.right, r.right), bottom: Math.min(box.bottom, r.bottom) };
  }
  return box;
}

/** Below its button, above it when there is more room, over it when neither side has any; never wider or higher than fits. */
function place(panel: HTMLElement, root: HTMLElement, { align = 'left', gap = 4 }: Placing): { x: number; y: number } {
  // The window is read without the panel: one that sticks out, if only now, makes a phone report a larger window.
  panel.style.display = 'none';
  const box = bounds(root);
  const button = root.getBoundingClientRect();
  Object.assign(panel.style, { display: '', left: '0px', top: `${root.offsetHeight + gap}px`, width: '', maxWidth: '', maxHeight: '' });
  const room = box.right - box.left - 2 * EDGE;
  if (panel.getBoundingClientRect().width > room) panel.style.maxWidth = `${room}px`;
  const start = panel.getBoundingClientRect();
  const { width, height } = start;
  // A panel sized by its text would get another width once it is moved.
  panel.style.width = `${width}px`;
  const below = box.bottom - EDGE - button.bottom - gap;
  const above = button.top - gap - box.top - EDGE;
  let top = button.bottom + gap;
  let max = below;
  if (height > below && above > below) {
    max = above;
    top = button.top - gap - Math.min(height, above);
  }
  if (height > max && max < LEAST) {
    max = box.bottom - box.top - 2 * EDGE;
    top = Math.max(box.top + EDGE, box.bottom - EDGE - Math.min(height, max));
  }
  // A margin on the panel (the meter's list on its side) is part of where it would like to be.
  const margin = start.left - button.left;
  const wanted = (align === 'left' ? button.left : button.right - width) + margin;
  const left = Math.max(box.left + EDGE, Math.min(wanted, box.right - EDGE - width));
  panel.style.maxHeight = `${max}px`;
  panel.style.left = `${left - button.left - margin}px`;
  panel.style.top = `${top - button.top}px`;
  const at = layoutPosition(root);
  return { x: at.x + left - button.left - margin, y: at.y + top - button.top };
}

/**
 * Where everything that opens beside a button is put: menus, popovers and tips. `panel` is positioned absolutely inside
 * `root`, which is positioned and holds the button. Worked out here, not by CSS anchoring, which older iPhones lack.
 */
export function usePlaced(open: boolean, panel: RefObject<HTMLElement | null>, root: RefObject<HTMLElement | null>, { align, gap }: Placing = {}): void {
  /** Where the panel was put, in layout coordinates: those don't change with scrolling. */
  const spot = useRef<{ x: number; y: number } | null>(null);
  useLayoutEffect(() => {
    const el = panel.current;
    if (!open || !el) return;
    const fit = () => { spot.current = place(el, root.current!, { align, gap }); };
    fit();
    window.addEventListener('resize', fit);
    return () => window.removeEventListener('resize', fit);
  }, [open, panel, root, align, gap]);
  // What is ticked in the panel can move the button to another row: the panel stays where it is.
  useLayoutEffect(() => {
    const el = panel.current;
    if (!open || !el || !spot.current) return;
    const at = layoutPosition(root.current!);
    Object.assign(el.style, { left: `${spot.current.x - at.x}px`, top: `${spot.current.y - at.y}px` });
  });
}
