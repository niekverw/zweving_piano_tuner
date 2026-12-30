import { useSyncExternalStore } from 'react';
import { readPalette, type Palette, type Surface } from '../theme';

/**
 * The palettes canvases draw with, read from the CSS variables. Read again, and every canvas set up again, when
 * `data-theme` on <html> changes (the theme setting, or the system behind it) and when a font has arrived: a canvas
 * paints its text once, so what it drew with a fallback font would stay.
 */
const cache = new Map<Surface, Palette>();
const listeners = new Set<() => void>();
let stop: (() => void) | null = null;

function changed() {
  cache.clear();
  listeners.forEach((listener) => listener());
}

function start(): () => void {
  const observer = new MutationObserver(changed);
  observer.observe(document.documentElement, { attributeFilter: ['data-theme'] });
  const fonts = document.fonts;
  fonts?.addEventListener?.('loadingdone', changed);
  return () => {
    observer.disconnect();
    fonts?.removeEventListener?.('loadingdone', changed);
  };
}

function subscribe(listener: () => void): () => void {
  if (listeners.size === 0) {
    cache.clear();   // the theme may have changed while nothing was listening
    stop = start();
  }
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
    if (listeners.size === 0) stop?.();
  };
}

export function usePalette(surface: Surface = 'page'): Palette {
  return useSyncExternalStore(subscribe, () => {
    let palette = cache.get(surface);
    if (!palette) cache.set(surface, palette = readPalette(surface));
    return palette;
  });
}
