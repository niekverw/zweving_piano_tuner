/** What the page about the Zweving curve shows: the settings as the engine has them and curves of real pianos. */
import curveCsv from '../../../../../docs/literature/data/zweving-curve.csv?raw';
import { midiToNoteName } from '../../../utils/midi';
import { parseCsv } from '../technical/csv';
import { median, points } from '../technical/data';
import settings from './curveSettings.json'; // written by `python -m evaluation.golden`, see backend/evaluation/golden.py

export const LINE = settings.modelled_b, VALUES = settings.tuning, MEASURE = settings.measurement, PRESETS = settings.presets, SOURCES_OF = settings.sources, EXAMPLES = settings.examples;

/** A key as it is written in a text. */
export const key = (midi: number) => midiToNoteName(midi).replace('#', '♯');

const table = parseCsv(curveCsv); // written by backend/evaluation/doc_numbers.py

type Column = 'B_measured' | 'B_line' | 'recorded' | 'mild' | 'normal' | 'wide' | 'normal_even_bass';
export const ofPiano = (piano: string, column: Column) => points(table.filter((r) => r.piano === piano), column);

/** How far apart the Normal curves of all pianos are at most, from one key to another. */
export const apart = (from: number, to: number) => {
  const spread = new Map<string, number[]>();
  for (const r of table) if (r.normal !== '' && Number(r.midi) >= from && Number(r.midi) <= to) spread.set(r.midi, [...(spread.get(r.midi) ?? []), Number(r.normal)]);
  return Math.max(...[...spread.values()].map((cents) => Math.max(...cents) - Math.min(...cents)));
};

/** The piano in the graphs of the line and of the stretches: its line has a clear step. */
export const EXAMPLE = 'Henry F. Miller spinet';
/** Pianos that were in tune when they were recorded, as far as the papers say. */
export const TUNED = ['Bösendorfer grand (RWC)', 'Steinway grand (RWC)', 'Steinway grand (Iowa)', 'Kawai K18 upright'];
/** An electric grand with very stiff bass strings. */
export const STIFF = 'Yamaha CP70';

export const REGIONS = [
  { name: 'A0–B1', from: 21, to: 35 }, { name: 'C2–B2', from: 36, to: 47 }, { name: 'C3–C6', from: 48, to: 84 }, { name: 'C♯6–C8', from: 85, to: 108 },
];
const MIDDLE = REGIONS[2];
const within = ({ from, to }: { from: number; to: number }) => ([midi]: readonly [number, number]) => midi >= from && midi <= to;

const minus = (recorded: [number, number][], curve: [number, number][]) => {
  const at = new Map(curve);
  return recorded.flatMap(([midi, cents]): [number, number][] => (at.has(midi) ? [[midi, cents - at.get(midi)!]] : []));
};
/** How far the middle of the keyboard was recorded above a curve. */
const above = (raw: [number, number][]) => median(raw.filter(within(MIDDLE)).map(([, d]) => d));

/** Recorded pitch minus a curve, per key, after the middle of the keyboard was laid on the curve. */
export function differences(recorded: [number, number][], curve: [number, number][]): [number, number][] {
  const raw = minus(recorded, curve), shift = above(raw);
  return raw.map(([midi, d]) => [midi, d - shift]);
}

export interface Region { notes: number; mean: number; typical: number }
/** Per part of the keyboard: how many notes, the average difference and the middle one of the sizes; null without notes. */
export const byRegion = (difference: [number, number][]): (Region | null)[] => REGIONS.map((region) => {
  const d = difference.filter(within(region)).map(([, v]) => v);
  return d.length === 0 ? null : { notes: d.length, mean: d.reduce((a, b) => a + b, 0) / d.length, typical: median(d.map(Math.abs)) };
});

/** The recorded tunings against Normal and Wide, each laid on the middle by itself. */
export const AGAINST = TUNED.map((name) => {
  const recorded = ofPiano(name, 'recorded'), [normal, wide] = (['normal', 'wide'] as const).map((s) => ofPiano(name, s));
  const off = differences(recorded, normal);
  return { name, off, normal: byRegion(off), wide: byRegion(differences(recorded, wide)) };
});
/** How far the typical note is from Normal in parts of the keyboard: the least and the most of all pianos, as "0.7 to 0.9". */
export const typical = (...parts: number[]) => {
  const all = AGAINST.flatMap(({ normal }) => parts.flatMap((part) => normal[part]?.typical ?? []));
  return `${Math.min(...all).toFixed(1)} to ${Math.max(...all).toFixed(1)}`;
};
/** The recorded note that is furthest from Normal. */
export const largestDistance = () => {
  const { name, midi, d } = AGAINST.flatMap(({ name, off }) => off.map(([midi, d]) => ({ name, midi, d }))).reduce((a, b) => (Math.abs(b.d) > Math.abs(a.d) ? b : a));
  return { name, key: key(midi), cents: Math.abs(d).toFixed(0) };
};
/** How many cents closer the average is with the second curve. */
export const gain = (one: Region, other: Region) => Math.abs(one.mean) - Math.abs(other.mean);

/** The weights after the key number in a list of anchors, at a key: linear between the anchors, the same beyond them. */
export function weightsAt(anchors: number[][], midi: number): number[] {
  const after = anchors.findIndex(([k]) => k >= midi);
  if (after === -1) return anchors[anchors.length - 1].slice(1);
  if (after === 0) return anchors[0].slice(1);
  const [from, to] = [anchors[after - 1], anchors[after]], share = (midi - from[0]) / (to[0] - from[0]);
  return from.slice(1).map((w, i) => w + share * (to[i + 1] - w));
}

/** The octaves in the order of `pair_anchors`. */
export const OCTAVES = ['2:1', '4:2', '6:3', '8:4'];
/** "6:3", or "0.7 × 2:1 + 0.3 × 4:2". */
export const mixture = (weights: number[]) => {
  const parts = weights.flatMap((w, i) => (w > 1e-9 ? [{ w, name: OCTAVES[i] }] : []));
  return parts.length === 1 ? parts[0].name : parts.map(({ w, name }) => `${+w.toFixed(2)} × ${name}`).join(' + ');
};
