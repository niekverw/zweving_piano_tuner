import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { SOURCES } from '../sources';
import { parseCsv } from './csv';
import { firstPartialShift, fromYoung, octaveWidening } from './theory';

describe('theory', () => {
  // The values of the table in docs/literature/README.md
  it('widens octaves as derived', () => {
    expect([1, 2, 3].map((j) => +octaveWidening(j, 1e-3, 1e-3).toFixed(2))).toEqual([2.59, 10.28, 22.86]);
  });
  it('puts the first partial above f0', () => {
    expect(firstPartialShift(1e-2)).toBeCloseTo(8.61, 2);
  });
  it('turns 0.3 cent per n² at middle C into B', () => {
    expect(fromYoung(0.3)).toBeCloseTo(3.47e-4, 6);
  });
});

describe('parseCsv', () => {
  it('keeps commas and quotes in quoted cells, and empty cells', () => {
    expect(parseCsv('a,b,c\n"x, ""y""",,2\n')).toEqual([{ a: 'x, "y"', b: '', c: '2' }]);
  });
  it('refuses a row with a cell too many', () => {
    expect(() => parseCsv('a,b\n1,2,3')).toThrow('row 2');
  });
});

it('names only known sources in the CSV files', () => {
  const ids = ['studies', 'limitations'].flatMap((name) => parseCsv(readFileSync(`../docs/literature/data/${name}.csv`, 'utf8')))
    .flatMap((r) => r.refs.split(' ')).filter(Boolean);
  expect(ids.length).toBeGreaterThan(50);
  expect(ids.filter((id) => !(id in SOURCES))).toEqual([]);
});
