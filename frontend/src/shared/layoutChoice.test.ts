import { describe, expect, it } from 'vitest';
import { fitLayout, mostStrings, stringTotal, withMost, withSinglesEnd } from './layoutChoice';

const range = { key_min: 21, key_max: 108 };
const common = { singlesEnd: 28, pairsEnd: 44 };

describe('string layout controls', () => {
  it('stores one string everywhere, only pairs above the singles, and back', () => {
    expect(withMost(common, range, 1)).toEqual({ singlesEnd: 108, pairsEnd: 108 });
    expect(withMost(common, range, 2)).toEqual({ singlesEnd: 28, pairsEnd: 108 });
    expect(withMost({ singlesEnd: 108, pairsEnd: 108 }, range, 3)).toEqual(common);
    for (const most of [1, 2, 3] as const) expect(mostStrings(withMost(common, range, most), range)).toBe(most);
  });

  it('moves the end of the singles without inventing pairs', () => {
    expect(withSinglesEnd(common, range, 20)).toEqual({ singlesEnd: 20, pairsEnd: 44 });
    expect(withSinglesEnd(common, range, 50)).toEqual({ singlesEnd: 50, pairsEnd: 50 });
    expect(withSinglesEnd({ singlesEnd: 30, pairsEnd: 30 }, range, 21)).toEqual({ singlesEnd: 21, pairsEnd: 21 });
    expect(withSinglesEnd({ singlesEnd: 30, pairsEnd: 108 }, range, 21)).toEqual({ singlesEnd: 21, pairsEnd: 108 });
  });

  it('follows other keys: none stays none, to the top stays to the top, and every border fits', () => {
    const cp70 = { key_min: 28, key_max: 100 };
    expect(fitLayout({ singlesEnd: 27, pairsEnd: 100 }, cp70, range)).toEqual({ singlesEnd: 20, pairsEnd: 108 });
    expect(fitLayout({ singlesEnd: 27, pairsEnd: 27 }, cp70, range)).toEqual({ singlesEnd: 20, pairsEnd: 20 });
    expect(fitLayout(common, range, { key_min: 40, key_max: 60 })).toEqual({ singlesEnd: 39, pairsEnd: 44 });
    expect(fitLayout(common, range, { key_min: 21, key_max: 25 })).toEqual({ singlesEnd: 25, pairsEnd: 25 });
    expect(stringTotal(common, range)).toBe(8 + 16 * 2 + 64 * 3);
  });
});
