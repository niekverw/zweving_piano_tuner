import { recommendedId, REFERENCE_ID as REFERENCE_METHOD_ID, methodName } from '../methods';
import type { ProfileInfo } from '../types';
import { presetName } from './profiles';

/** The three kinds of target besides a measured method. */
export const ET_ID = 'equal_temperament';
export const REFERENCE_ID = REFERENCE_METHOD_ID;

const ET_LABEL = 'Equal temperament';
/** The generic curve's name, from the method list. */
const referenceLabel = (): string => methodName(REFERENCE_ID);
/** The name of anything Tune can follow. */
export const choiceLabel = (id: string): string => (id === REFERENCE_ID ? referenceLabel() : id === ET_ID ? ET_LABEL : methodName(id));

/** The same with the stretch it is drawn with: "Zweving curve: Wide". */
export function followedCurveName(id: string, stretch: { methodId: string | undefined; all: readonly ProfileInfo[]; current: string }): string {
  const preset = id === stretch.methodId ? stretch.all.find((p) => p.name === stretch.current) : undefined;
  return `${choiceLabel(id)}${preset ? `: ${presetName(preset)}` : ''}`;
}

/** First choice before the user picks: the recommended method when it has a run. Without it the generic curve, never a method
 * that is there to compare; ET while nothing has been calculated. */
export function defaultTarget(methodsWithRuns: readonly string[]): string {
  const rec = recommendedId();
  if (rec && methodsWithRuns.includes(rec)) return rec;
  return methodsWithRuns.length > 0 ? REFERENCE_ID : ET_ID;
}

export type Target =
  | { kind: 'ok'; cents: number }
  | { kind: 'none' };

/**
 * The target for one note under a choice. ET is always 0. A method or the generic curve may have no
 * value for the note: that is `none`, never a silent fall-back to ET.
 */
export function targetFor(
  choice: string,
  midi: number,
  deviationsOf: (choice: string) => Record<string, number> | null | undefined,
  reference: Record<number, number>,
): Target {
  if (choice === ET_ID) return { kind: 'ok', cents: 0 };
  const v = choice === REFERENCE_ID ? reference[midi] : deviationsOf(choice)?.[String(midi)];
  return typeof v === 'number' && Number.isFinite(v) ? { kind: 'ok', cents: v } : { kind: 'none' };
}

/** The target's numbers only, "+3.7 ¢ · 441.2 Hz": the chosen method is already named by the dropdown. */
export function targetLine(cents: number, hz: number, signed: (c: number) => string): string {
  return `${signed(cents)} ¢ · ${hz.toFixed(1)} Hz`;
}
