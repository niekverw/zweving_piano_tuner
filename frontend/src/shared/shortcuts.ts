import { useEffect, useRef } from 'react';
import { useSettings } from '../stores/settings';

/**
 * Page-wide keyboard shortcuts. Keys that belong to one focused control (the arrows of the piano keyboard or of a
 * segmented control, Escape in a dialog) stay with that control and are not registered here.
 */

/** Actions by `KeyboardEvent.key`; a letter is given in lower case. */
export type Shortcuts = Record<string, () => void>;

/** Newest last: when two parts of the screen claim a key, the one that appeared last has it. */
const registry: { current: Shortcuts }[] = [];

/** A key press that is meant for something else: a field, a dialog or menu, or the browser. */
function isElsewhere(e: KeyboardEvent): boolean {
  if (e.defaultPrevented || e.repeat || e.isComposing || e.ctrlKey || e.metaKey || e.altKey || e.shiftKey) return true;
  if (document.querySelector('[aria-modal="true"], [role="menu"]')) return true;
  const target = e.target instanceof Element ? e.target : null;
  if (target?.closest('input, textarea, select, [contenteditable]:not([contenteditable="false"])')) return true;
  // Space and Enter press the focused control.
  return (e.key === ' ' || e.key === 'Enter') && !!target?.closest('button, a[href], summary, [role="button"]');
}

function onKeyDown(e: KeyboardEvent) {
  if (isElsewhere(e)) return;
  // WCAG 2.1.4: shortcuts of a single character (a letter, digit, sign or space) can be switched off.
  const character = e.key.length === 1;
  if (character && !useSettings.getState().singleKeyShortcuts) return;
  const key = character ? e.key.toLowerCase() : e.key;
  for (let i = registry.length - 1; i >= 0; i--) {
    const action = registry[i].current[key];
    if (action) {
      e.preventDefault();
      action();
      return;
    }
  }
}

/** Register shortcuts for as long as the component is mounted. The actions may change from render to render. */
export function useShortcuts(shortcuts: Shortcuts): void {
  const entry = useRef(shortcuts);
  useEffect(() => { entry.current = shortcuts; });
  useEffect(() => {
    if (registry.length === 0) document.addEventListener('keydown', onKeyDown);
    registry.push(entry);
    return () => {
      registry.splice(registry.indexOf(entry), 1);
      if (registry.length === 0) document.removeEventListener('keydown', onKeyDown);
    };
  }, []);
}
