/**
 * Methods in the app: what each one IS (name, explanation, About text, tag, order, group, flags) comes
 * from the backend (`GET /api/methods`, held once in `useMethodCatalogue`); this file adds only how a
 * method is DRAWN (colour, marker, dash) and the lookups everything else uses. No method text is
 * written in the frontend.
 *
 * A curve is told apart by width, dash and marker, never by hue: the chart draws the curve Tune follows in ink and
 * every other in the grey `curve`. A method the backend knows but this file has no style for is drawn thin and solid,
 * and a test flags it.
 */
import { useEffect } from 'react';
import { create } from 'zustand';
import { getMethods } from '../api/client';
import type { MethodAboutEntry, MethodEntry } from '../types';

export type MarkerShape = 'square' | 'diamond' | 'plus' | 'circle' | 'triangle' | 'none';

export interface MethodStyle {
  /** Line width in CSS px. */
  width: number;
  marker: MarkerShape;
  /** Whether the marker is drawn filled. */
  markerFilled: boolean;
  /** SVG stroke-dasharray: "none" for solid. */
  dash: string;
}

const style = (width: number, dash: string, marker: MarkerShape, markerFilled = false): MethodStyle => ({ width, dash, marker, markerFilled });

/** How each method id is drawn. The only per-method data kept in the frontend. */
export const METHOD_STYLES: Record<string, MethodStyle> = {
  modelled_b: style(4, 'none', 'triangle', true),
  railsback_reference: style(2, '2 5', 'none'),
  railsback_pfd: style(1.5, 'none', 'diamond', true),
  railsback_nmf: style(1.5, '7 4', 'plus'),
  railsback_best: style(1.5, '2 3', 'circle'),
  entropy: style(1.5, 'none', 'square', true),
  entropy_ept: style(1.5, '11 3 2 3', 'circle', true),
  cri: style(1.5, '14 5', 'triangle'),
};

export const FALLBACK_STYLE: MethodStyle = style(1.5, 'none', 'circle');

/** A marker around (0, 0) for a radius r, as lines through points (closed, but for the plus); null for the circle. */
export function markerLines(shape: MarkerShape, r: number): [number, number][][] | null {
  const R = r + 1;
  if (shape === 'square') return [[[-r, -r], [r, -r], [r, r], [-r, r]]];
  if (shape === 'diamond') return [[[0, -R], [R, 0], [0, R], [-R, 0]]];
  if (shape === 'triangle') return [[[0, -R], [R, r], [-R, r]]];
  if (shape === 'plus') return [[[-R, 0], [R, 0]], [[0, -R], [0, R]]];
  return null;
}

/** A backend method entry with its drawing style. */
export type Method = MethodEntry & MethodStyle;
export type MethodAbout = MethodAboutEntry;

/** Id of the generic reference curve (the same one the backend lists with `reference: true`). */
export const REFERENCE_ID = 'railsback_reference';

interface CatalogueState {
  entries: MethodEntry[];
  status: 'idle' | 'loading' | 'ready' | 'failed';
  load: () => Promise<void>;
}

/** The backend's method list, fetched once. */
export const useMethodCatalogue = create<CatalogueState>((set, get) => ({
  entries: [],
  status: 'idle',
  load: async () => {
    if (get().status === 'loading' || get().status === 'ready') return;
    set({ status: 'loading' });
    try {
      set({ entries: (await getMethods()).methods, status: 'ready' });
    } catch {
      set({ status: 'failed' });
    }
  },
}));

let cache: { entries: MethodEntry[]; list: Method[] } = { entries: [], list: [] };

/** Every method the backend lists, in its order, with styles (the reference curve included). */
function all(): readonly Method[] {
  const { entries } = useMethodCatalogue.getState();
  if (cache.entries !== entries) {
    cache = {
      entries,
      list: [...entries].sort((a, b) => a.order - b.order).map((e) => ({ ...e, ...(METHOD_STYLES[e.id] ?? FALLBACK_STYLE) })),
    };
  }
  return cache.list;
}

/** Methods that are run on a piano, in display order (the reference curve is not one). */
export function methods(): readonly Method[] {
  return all().filter((m) => !m.reference);
}

/** The reference curve, or undefined before the catalogue has loaded. */
export function referenceMethod(): Method | undefined {
  return all().find((m) => m.reference);
}

export function getMethod(id: string): Method | undefined {
  return all().find((m) => m.id === id);
}

/** Methods the UI starts and shows, in display order. */
function offeredMethods(): readonly Method[] {
  return methods().filter((m) => m.offered);
}

/** Ids of the offered methods, in display order. */
export function offeredIds(): string[] {
  return offeredMethods().map((m) => m.id);
}

/** `offeredIds` for screens outside the MethodsGate: fetches the list, and is null until it has arrived. */
export function useOfferedIds(): string[] | null {
  const ready = useMethodCatalogue((s) => s.status === 'ready');
  const load = useMethodCatalogue((s) => s.load);
  useEffect(() => { void load(); }, [load]);
  return ready ? offeredIds() : null;
}

/** Methods that exist but are not offered, each with its reason. */
export function hiddenMethods(): readonly Method[] {
  return methods().filter((m) => !m.offered);
}

/**
 * The two levels every screen uses. Main, "To tune by": the recommended method and the generic curve that stands in for
 * it. Everything else is "Other methods", there to compare.
 */
export const isMain = (m: { recommended: boolean; reference: boolean }): boolean => m.recommended || m.reference;
export const MAIN_HEADING = 'To tune by';
export const OTHER_HEADING = 'Other methods';

/** Main methods first (the recommended one before the generic curve), then the others in their own order. */
function mainFirst<T>(items: readonly T[], idOf: (item: T) => string): T[] {
  const rank = (id: string) => { const m = getMethod(id); return m?.recommended ? 0 : m?.reference ? 1 : 2; };
  return [...items].sort((a, b) => rank(idOf(a)) - rank(idOf(b)));
}

/** The key of a method's block in About: variants of one idea share a block. */
export const aboutKey = (id: string): string => getMethod(id)?.about.group ?? id;

/** What the About section explains: the offered methods and the reference curve, main ones first. */
export function aboutList(): readonly Method[] {
  const ref = referenceMethod();
  return mainFirst(ref ? [...offeredMethods(), ref] : offeredMethods(), (m) => m.id);
}

/** Methods that are here to compare, not to tune by. */
export const isResearch = (m: { research: boolean }): boolean => m.research;

/** The method the app pre-selects when it has a run, if any. */
export function recommendedId(): string | undefined {
  return methods().find((m) => m.recommended)?.id;
}

/** Display name for any method id, including ones this UI does not know. */
export function methodName(id: string): string {
  return getMethod(id)?.name ?? id;
}

/**
 * A method's name split at a trailing bracket: "Generic stretch (published average, not your piano)" becomes the
 * short name "Generic stretch" and the note "published average, not your piano". Chips and rows show the short
 * name; the note goes in a tooltip.
 */
export function methodShortName(id: string): { short: string; note: string | null } {
  const m = /^(.*?)\s*\((.+)\)$/.exec(methodName(id));
  return m ? { short: m[1], note: m[2] } : { short: methodName(id), note: null };
}
