import { useLayoutEffect, useRef, type FocusEvent, type RefObject } from 'react';

/**
 * Keeps the keyboard's place when the focused button goes away (the take moved on, the note was chosen): focus moves
 * to `fallback` instead of the top of the page. Returns the handler for `onFocus` of the part that holds the buttons.
 */
export function useFocusFallback(fallback: RefObject<HTMLElement | null>): (e: FocusEvent) => void {
  const focused = useRef<Element | null>(null);
  useLayoutEffect(() => {
    if (!focused.current || focused.current.isConnected) return;
    focused.current = null;
    if (document.activeElement === document.body) fallback.current?.focus();
  });
  return (e) => { focused.current = e.target; };
}
