import React, { useSyncExternalStore } from 'react';
import Segmented from './Segmented';
import { useSettings, type ThemeChoice as Choice } from '../stores/settings';

const OPTIONS: { value: Choice; label: string }[] = [
  { value: 'system', label: 'System' }, { value: 'light', label: 'Light' }, { value: 'dark', label: 'Dark' },
];

/** The theme in force, from <html> (shared/followTheme.ts puts it there). */
function useShownTheme(): string {
  return useSyncExternalStore(
    (changed) => {
      const observer = new MutationObserver(changed);
      observer.observe(document.documentElement, { attributeFilter: ['data-theme'] });
      return () => observer.disconnect();
    },
    () => document.documentElement.dataset.theme ?? 'light',
  );
}

/** System, light or dark. */
const ThemeChoice: React.FC = () => {
  const theme = useSettings((s) => s.theme);
  const set = useSettings((s) => s.set);
  const shown = useShownTheme();
  return (
    <div className="flex flex-col items-start gap-2">
      <Segmented label="Theme" hideLabel options={OPTIONS} value={theme} onChange={(t) => set('theme', t)} />
      <p className="text-sm text-ink-soft">System follows your device{theme === 'system' ? `, now ${shown}` : ''}.</p>
    </div>
  );
};

export default ThemeChoice;
