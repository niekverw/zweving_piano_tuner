import { describe, it, expect, afterEach, beforeEach, vi } from 'vitest';
import html from '../../index.html?raw';
import { useSettings } from '../stores/settings';
import { followTheme, resolveTheme } from './followTheme';

let dark = false;
const listeners = new Set<() => void>();
const setSystem = (value: boolean) => { dark = value; listeners.forEach((l) => l()); };
const theme = () => document.documentElement.dataset.theme;

beforeEach(() => {
  localStorage.clear();
  dark = false;
  vi.stubGlobal('matchMedia', () => ({
    get matches() { return dark; },
    addEventListener: (_: string, l: () => void) => listeners.add(l),
    removeEventListener: (_: string, l: () => void) => listeners.delete(l),
  }));
});
afterEach(() => { useSettings.getState().set('theme', 'system'); vi.unstubAllGlobals(); delete document.documentElement.dataset.theme; });

describe('theme', () => {
  it('follows the computer live until a theme is chosen', () => {
    const stop = followTheme();
    expect(theme()).toBe('light');
    setSystem(true);
    expect(theme()).toBe('dark');
    useSettings.getState().set('theme', 'light');
    expect(theme()).toBe('light');
    setSystem(false);
    setSystem(true);
    expect(theme()).toBe('light');
    useSettings.getState().set('theme', 'system');
    expect(theme()).toBe('dark');
    stop();
    expect(listeners.size).toBe(0);
  });

  it('is set before the first paint by the same rule', () => {
    const script = /<script>([\s\S]*?)<\/script>/.exec(html)![1];
    for (const stored of [null, '{"theme":"light"}', '{"theme":"dark"}', '{"theme":"system"}', '{"theme":"pink"}', '{broken']) {
      for (const system of [false, true]) {
        dark = system;
        localStorage.clear();
        if (stored !== null) localStorage.setItem('pianotuner.settings', stored);
        new Function(script)();
        const choice = stored === '{"theme":"light"}' ? 'light' : stored === '{"theme":"dark"}' ? 'dark' : 'system';
        expect(theme(), `${stored} ${system}`).toBe(resolveTheme(choice, system));
      }
    }
  });
});
