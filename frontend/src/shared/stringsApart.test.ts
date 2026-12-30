import { expect, it } from 'vitest';
import { session } from '../test/factories';
import { stringsApart } from './stringsApart';

const gap = { unison_split_cents: 8.6 };

it('a gap counts only on a passed note that has more than one string', () => {
  const own = session({ key_min: 28, key_max: 100, single_string_max: 42, double_string_max: 100 });
  expect(stringsApart(43, gap, 'passed', own)).toBe(9);
  expect(stringsApart(43, gap, 'estimated', own)).toBe(9);
  expect(stringsApart(42, gap, 'passed', own)).toBeNull();
  // Without a layout of its own nobody knows how many strings the note has.
  expect(stringsApart(21, gap, 'passed', session())).toBe(9);
  expect(stringsApart(43, gap, 'doubtful', own)).toBeNull();
  expect(stringsApart(43, { unison_split_cents: null }, 'passed', own)).toBeNull();
});
