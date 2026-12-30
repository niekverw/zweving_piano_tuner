import { describe, it, expect, vi, beforeEach } from 'vitest';

/** Choices people already have in their browsers, written out as earlier versions of the app stored them. */
const SAVED = {
  'pianotuner.compareMethods': '{"5":["modelled_b","railsback_pfd"],"9":[]}',
};

describe('saved per-piano choices survive', () => {
  beforeEach(() => {
    localStorage.clear();
    for (const [key, value] of Object.entries(SAVED)) localStorage.setItem(key, value);
    vi.resetModules(); // the stores read storage when their module loads
  });

  it('methods drawn on Compare', async () => {
    const { useCompareChoice } = await import('./compareChoice');
    expect(useCompareChoice.getState().byPiano).toEqual({ 5: ['modelled_b', 'railsback_pfd'], 9: [] });
    useCompareChoice.getState().choose(2, ['entropy']);
    expect(localStorage.getItem('pianotuner.compareMethods')).toBe('{"2":["entropy"],"5":["modelled_b","railsback_pfd"],"9":[]}');
  });

  it('and what cannot be read is left out', async () => {
    for (const [stored, read] of [['nope', {}], ['[1]', {}], ['{"a":["x"],"3":"x","4":["ok"]}', { 4: ['ok'] }]] as const) {
      vi.resetModules();
      localStorage.setItem('pianotuner.compareMethods', stored);
      const { useCompareChoice } = await import('./compareChoice');
      expect(useCompareChoice.getState().byPiano).toEqual(read);
    }
  });
});
