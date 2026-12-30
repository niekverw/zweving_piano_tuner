import { describe, it, expect } from 'vitest';
import { defaultVisible, resolveVisible } from './compareChoice';

describe('which methods are drawn', () => {
  it('by default only the recommended method', () => {
    expect(defaultVisible(['entropy', 'railsback_best', 'modelled_b', 'railsback_pfd'])).toEqual(['modelled_b']);
  });
  it('with neither, everything that has a run (the old behaviour)', () => {
    expect(defaultVisible(['entropy', 'railsback_pfd'])).toEqual(['entropy', 'railsback_pfd']);
  });
  it('a stored choice wins, limited to methods that still have a run', () => {
    expect(resolveVisible(['entropy', 'cri'], ['modelled_b', 'entropy'])).toEqual(['entropy']);
  });
  it('a stored empty choice draws nothing', () => {
    expect(resolveVisible([], ['modelled_b', 'railsback_best'])).toEqual([]);
  });
  it('a stored choice of which nothing is available any more falls back to the default', () => {
    expect(resolveVisible(['cri'], ['modelled_b', 'railsback_best'])).toEqual(['modelled_b']);
  });
});

describe('the generic reference curve chip', () => {
  it('is never part of the default, but can be chosen alone', () => {
    expect(defaultVisible(['entropy', 'railsback_pfd', 'railsback_reference'])).toEqual(['entropy', 'railsback_pfd']);
    expect(resolveVisible(['railsback_reference'], ['modelled_b', 'railsback_best', 'railsback_reference'])).toEqual(['railsback_reference']);
    expect(resolveVisible(['modelled_b', 'railsback_reference'], ['modelled_b', 'railsback_best', 'railsback_reference'])).toEqual(['modelled_b', 'railsback_reference']);
  });
});
