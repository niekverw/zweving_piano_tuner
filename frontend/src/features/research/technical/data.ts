/** The numbers of the technical review: docs/literature/data, which the page also offers as downloads (src/prerender.tsx). */
import listeningCsv from '../../../../../docs/literature/data/listening-tests.csv?raw';
import stiffnessCsv from '../../../../../docs/literature/data/stiffness.csv?raw';
import stretchCsv from '../../../../../docs/literature/data/stretch.csv?raw';
import studiesCsv from '../../../../../docs/literature/data/studies.csv?raw';
import comparisonsCsv from '../../../../../docs/literature/data/tuner-comparisons.csv?raw';
import { parseCsv } from './csv';

export const listening = parseCsv(listeningCsv);
export const stiffness = parseCsv(stiffnessCsv);
export const stretch = parseCsv(stretchCsv);
export const studies = parseCsv(studiesCsv);
export const comparisons = parseCsv(comparisonsCsv);

/** The instruments we measured, by the names that backend/evaluation/doc_numbers.py writes in stiffness.csv. */
export const GRANDS = ['Steinway grand (Iowa)', 'Steinway grand (RWC)', 'Bösendorfer grand (RWC)', 'Yamaha grand (RWC)'];
export const OTHERS = ['Yamaha CP70', 'Henry F. Miller spinet', 'Kawai K18 upright', 'Sampled piano'];

/** The filled cells of one column against the key. */
export const points = (rows: Record<string, string>[], column: string): [number, number][] =>
  rows.filter((r) => r[column] !== '').map((r) => [Number(r.midi), Number(r[column])]);

export const median = (values: number[]): number => {
  const sorted = [...values].sort((a, b) => a - b), half = sorted.length / 2;
  return (sorted[Math.floor(half)] + sorted[Math.ceil(half) - 1]) / 2;
};
