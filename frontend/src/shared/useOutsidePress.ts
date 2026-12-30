import { useEffect, type RefObject } from 'react';

/** Calls `onOutside` when a press starts outside `ref`, while `open`: how a menu, tip or popover closes. */
export function useOutsidePress(ref: RefObject<HTMLElement | null>, open: boolean, onOutside: () => void): void {
  useEffect(() => {
    if (!open) return;
    const press = (e: PointerEvent) => { if (!ref.current?.contains(e.target as Node)) onOutside(); };
    document.addEventListener('pointerdown', press);
    return () => document.removeEventListener('pointerdown', press);
  }, [ref, open, onOutside]);
}
