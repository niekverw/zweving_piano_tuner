import { useSyncExternalStore } from 'react';

const query = (media: string) => (typeof window.matchMedia === 'function' ? window.matchMedia(media) : null);

/** A hook that is true while the window answers to `media`. */
function mediaHook(media: string): () => boolean {
  const subscribe = (changed: () => void) => {
    const q = query(media);
    q?.addEventListener('change', changed);
    return () => q?.removeEventListener('change', changed);
  };
  const matches = () => query(media)?.matches ?? false;
  return () => useSyncExternalStore(subscribe, matches);
}

/** A phone, upright or on its side: Tune and Record are one screen that does not scroll. A small window on a computer is one too: the layout follows the room there is. */
export const usePhone = mediaHook('(max-width: 599px), (max-height: 499px) and (orientation: landscape)');

/** Room for Settings beside the page instead of over it. The same query is in index.css. */
export const useWide = mediaHook('(min-width: 1280px) and (min-height: 500px)');
