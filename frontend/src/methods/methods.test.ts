import { describe, it, expect } from 'vitest';
import { aboutList, offeredIds, recommendedId, referenceMethod, getMethod, methodName, METHOD_STYLES, REFERENCE_ID } from './index';
import { methodsFixture } from '../test/fixtures';

// Names, texts, order and flags belong to the backend (src/test/fixtures/methods.json is a saved copy of
// GET /api/methods); these tests check how the frontend combines that data with how methods are drawn.

describe('methods module', () => {
  it('every method the backend knows has a drawing style', () => {
    for (const e of methodsFixture.methods) expect(METHOD_STYLES[e.id], `no style for ${e.id}`).toBeDefined();
  });

  it('every curve is told apart from every other by width, dash or marker, without hue', () => {
    const drawn = Object.values(METHOD_STYLES).map((s) => `${s.width} ${s.dash} ${s.marker} ${s.markerFilled}`);
    expect(new Set(drawn).size).toBe(drawn.length);
  });

  it('falls back for unknown ids', () => {
    expect(methodName('mystery')).toBe('mystery');
  });
});

describe('generic reference curve', () => {
  it('is known to the lookups and follows the recommended method in the About list, but is not a method that is run or offered', () => {
    const ref = referenceMethod()!;
    expect(ref.id).toBe(REFERENCE_ID);
    expect(ref.reference).toBe(true);
    expect(ref.offered).toBe(false);
    expect(getMethod(REFERENCE_ID)).toBe(ref);
    expect(offeredIds()).not.toContain(REFERENCE_ID);
    expect(aboutList().slice(0, 2).map((m) => m.id)).toEqual([recommendedId(), REFERENCE_ID]);
  });
});
