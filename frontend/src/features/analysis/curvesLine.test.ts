import { describe, expect, it } from 'vitest';
import { curvesLine } from './curvesLine';

describe('the first line of the Curves button', () => {
  it('names the picked curve, else the one other drawn, else how many, else nothing', () => {
    expect(curvesLine(['fit', 'generic', 'pfd'], 'pfd', 'fit')).toEqual({ picked: 'pfd' });
    expect(curvesLine(['fit', 'generic'], 'pfd', 'fit')).toEqual({ one: 'generic' });
    expect(curvesLine(['fit', 'generic', 'pfd', 'nmf'], null, 'fit')).toEqual({ others: 3 });
    expect(curvesLine(['fit'], null, 'fit')).toBeNull();
  });
});
