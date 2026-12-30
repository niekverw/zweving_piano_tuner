/**
 * Geometry shared by the scope meter and its tests. One function maps cents to a horizontal
 * position, so the graticule, the in-tune band, the trace and the marker cannot disagree.
 */
import { METER_RANGE_CENTS } from './tuneState';
import { centsToHz } from '../../utils/cents';
import { midiToEtFreq, midiToNoteName } from '../../utils/midi';
import type { Guidance } from './guidance';

function clampCents(cents: number): number {
  return Math.max(-METER_RANGE_CENTS, Math.min(METER_RANGE_CENTS, cents));
}

/**
 * The scope's nonlinear cents axis: [cents, distance from the centre as a fraction of the full width].
 * The middle 40% of the width covers +/-5 cents, so small errors are easy to read.
 */
const SCOPE_STOPS: ReadonlyArray<readonly [number, number]> = [[0, 0], [5, 0.2], [20, 0.35], [METER_RANGE_CENTS, 0.5]];

/** Cents to a horizontal position, 0 (left edge, -METER_RANGE_CENTS) to 1 (right edge, +METER_RANGE_CENTS); 0 cents is 0.5. Clamped. */
export function centsToScopeX(cents: number): number {
  const c = clampCents(cents);
  const a = Math.abs(c);
  let d = 0.5;
  for (let i = 1; i < SCOPE_STOPS.length; i++) {
    const [c0, d0] = SCOPE_STOPS[i - 1];
    const [c1, d1] = SCOPE_STOPS[i];
    if (a <= c1) { d = d0 + ((a - c0) / (c1 - c0)) * (d1 - d0); break; }
  }
  return 0.5 + Math.sign(c) * d;
}

/** How much history the scope shows, in milliseconds. */
export const SCOPE_HISTORY_MS = 3000;

export interface ScopeSample { t: number; cents: number | null }

/**
 * Add a reading to the history and drop what is older than the window. Returns a new array.
 * A null reading is kept: it breaks the trace where there was no signal.
 */
export function pushScopeSample(
  history: ReadonlyArray<ScopeSample>, t: number, cents: number | null,
  windowMs: number = SCOPE_HISTORY_MS,
): ScopeSample[] {
  const out = history.filter((s) => t - s.t <= windowMs);
  out.push({ t, cents });
  return out;
}

/** Vertical position of a sample: 0 at the bottom edge (now), 1 at the top (the oldest shown). */
export function scopeAge(nowMs: number, sampleMs: number, windowMs: number = SCOPE_HISTORY_MS): number {
  return Math.min(1, Math.max(0, (nowMs - sampleMs) / windowMs));
}

/** One step of the marker damping: settles in about 0.3 s without overshoot. dt in ms. */
export function dampMarker(shown: number, target: number, dtMs: number, tauMs = 80): number {
  const k = 1 - Math.exp(-Math.max(0, dtMs) / tauMs);
  return shown + (target - shown) * k;
}

/** Longest time step the strobe will integrate, so a hidden tab does not make it jump. */
export const STROBE_MAX_DT_MS = 100;

/**
 * Strobe phase in degrees after `dtMs` at `turnsPerS` (strobeTurnsPerS), independent of the frame rate.
 * With no pitch (null) the strobe stands still.
 */
export function advanceStrobePhase(phaseDeg: number, turnsPerS: number | null, dtMs: number): number {
  if (turnsPerS === null || !Number.isFinite(turnsPerS)) return phaseDeg;
  const dt = Math.min(Math.max(dtMs, 0), STROBE_MAX_DT_MS);
  return (phaseDeg + turnsPerS * 360 * (dt / 1000)) % 360;
}

/** From here up the strobe is slowed down: C6. */
const STROBE_SLOW_FROM_HZ = midiToEtFreq(84);
/** How many Hz a small turn of the pin gives grows as this power of the key's frequency (docs/deviations.md, MET-01). */
const HZ_PER_PIN_TURN_POWER = 1.625;

/** How much slower the strobe turns than the beat: 1 up to C6, then such that the same turn of the pin looks the same. */
function strobePace(targetHz: number): number {
  return Math.min(1, (STROBE_SLOW_FROM_HZ / targetHz) ** HZ_PER_PIN_TURN_POWER);
}

/**
 * How fast the strobe turns, in turns per second: one per beat cycle (the error in Hz, detected minus target), slower
 * in the top octaves (strobePace). Only for the picture.
 * The strobe turns only while the guidance gives a direction (raise or lower), and then at the
 * pace of the cents figure the screen shows, so it can never turn on a reading the guidance
 * rejected (wrong note, unsteady). Otherwise it stands still: null.
 */
export function strobeTurnsPerS(
  guidance: { arrow: '↑' | '↓' | '✓' | null; cents: number | null } | null,
  targetHz: number | null,
): number | null {
  if (!guidance || targetHz === null || guidance.cents === null) return null;
  if (guidance.arrow !== '↑' && guidance.arrow !== '↓') return null;
  return (centsToHz(targetHz, guidance.cents) - targetHz) * strobePace(targetHz);
}

/** The short word the scope shows when there is no marker. */
export function scopeMessage(g: Guidance | null): string | null {
  if (!g) return 'NO SIGNAL';
  if (g.kind === 'wrongNote') return g.heardMidi !== null ? `WRONG NOTE: HEARD ${midiToNoteName(g.heardMidi).toUpperCase()}` : 'WRONG NOTE';
  if (g.kind === 'calibrating') return 'CALIBRATING';
  if (g.kind === 'silent') return 'NO SIGNAL';
  return null;
}
