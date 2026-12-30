import { useSettings, type ThemeChoice } from '../stores/settings';

type ThemeName = 'light' | 'dark';

const systemDark = () => window.matchMedia('(prefers-color-scheme: dark)');

export const resolveTheme = (choice: ThemeChoice, dark: boolean): ThemeName => (choice === 'system' ? (dark ? 'dark' : 'light') : choice);

/**
 * Keeps `data-theme` on <html> in step with the setting and, for "system", with the computer, live. The same rule
 * runs as a script in index.html, so that the first paint already has the right theme. Returns how to stop.
 */
export function followTheme(): () => void {
  const media = systemDark();
  const apply = () => {
    document.documentElement.dataset.theme = resolveTheme(useSettings.getState().theme, media.matches);
    // The system's own bar takes the page's colour, also when the theme is not the computer's.
    const page = getComputedStyle(document.documentElement).getPropertyValue('--color-page').trim();
    if (page) document.querySelectorAll<HTMLMetaElement>('meta[name="theme-color"]').forEach((m) => { m.content = page; });
  };
  apply();
  media.addEventListener('change', apply);
  const unsubscribe = useSettings.subscribe(apply);
  return () => {
    media.removeEventListener('change', apply);
    unsubscribe();
  };
}
