import { describe, it, expect } from 'vitest';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { f0MarginCents, measurePitch } from './measurePitch';
import { centsFromTarget } from './useEnginePitch';
import { centsToHz } from '../../utils/cents';

// shared/golden/ is written by the backend (cd backend && venv/bin/python -m evaluation.golden): what the engine says
// for fixed signals. The live meter must say the same.
const GOLDEN = resolve(__dirname, '../../../../shared/golden');

interface GoldenSignal {
  name: string; file: string; sample_rate: number; samples: number; midi: number; f_et_hz: number;
  engine: { status: string; f0_hz: number; B: number | null; B_assumed: number | null; cents_deviation: number; f0_sigma_cents: number | null; f0_estimated: boolean; n_partials: number; n_windows: number; window_f0_hz: number[] };
}

/** 16-bit mono PCM WAV to floats in [-1, 1), the same decoding soundfile does. */
function readWav(path: string): { x: Float64Array; sr: number } {
  const buf = readFileSync(path);
  let pos = 12;
  let sr = 0;
  while (pos + 8 <= buf.length) {
    const id = buf.toString('ascii', pos, pos + 4);
    const size = buf.readUInt32LE(pos + 4);
    if (id === 'fmt ') sr = buf.readUInt32LE(pos + 12);
    if (id === 'data') {
      const n = size / 2;
      const x = new Float64Array(n);
      for (let i = 0; i < n; i++) x[i] = buf.readInt16LE(pos + 8 + 2 * i) / 32768;
      return { x, sr };
    }
    pos += 8 + size + (size & 1);
  }
  throw new Error('no data chunk');
}

// The port is the engine's arithmetic: what differs is the fixture's rounding (at most 0.0002 cents, 1e-5 of B). Anything
// wider lets a changed fit pass: a tilt of a few per cent in the weights moves f0 by thousandths of a cent.
const SAME_CENTS = 0.001;
const SAME_B = 2e-5;

const cents = (a: number, b: number) => 1200 * Math.log2(a / b);
const golden = JSON.parse(readFileSync(`${GOLDEN}/pitch.json`, 'utf8')) as { signals: GoldenSignal[]; margin_signals: GoldenSignal[]; real_signals: GoldenSignal[] };

describe('engine pitch port against shared/golden/pitch.json', () => {
  // Two clean mid and bass signals go through nothing that another signal here does not (the engine's own golden test
  // still compares all of them).
  const covered = ['bass_E2', 'mid_C4'];
  for (const s of [...golden.signals, ...golden.margin_signals, ...golden.real_signals].filter((x) => !covered.includes(x.name))) {
    it(`${s.name}: f0, its sigma, B, cents and every window's f0 as the engine`, () => {
      const { x, sr } = readWav(`${GOLDEN}/${s.file}`);
      expect(sr).toBe(s.sample_rate);
      expect(x.length).toBe(s.samples);
      const fit = measurePitch(x, sr, s.f_et_hz);
      expect(fit.status).toBe(s.engine.status);
      expect(Math.abs(cents(fit.f0Hz as number, s.engine.f0_hz)), 'f0 (cents)').toBeLessThan(SAME_CENTS);
      expect(Math.abs((fit.centsDeviation as number) - s.engine.cents_deviation), 'cents vs ET').toBeLessThan(SAME_CENTS);
      const bGolden = s.engine.B ?? s.engine.B_assumed;
      const bOurs = fit.B ?? fit.BAssumed;
      expect(bOurs).not.toBeNull();
      expect(Math.abs((bOurs as number) / (bGolden as number) - 1), 'B (relative)').toBeLessThan(SAME_B);
      expect(fit.BAssumed !== null).toBe(s.engine.B_assumed !== null);
      expect(fit.f0Estimated, 'f0 rests on an assumed B').toBe(s.engine.f0_estimated);
      if (s.engine.f0_sigma_cents === null) expect(fit.f0SigmaCents).toBeNull();
      else expect(Math.abs((fit.f0SigmaCents as number) - s.engine.f0_sigma_cents), 'sigma of f0 (cents)').toBeLessThan(SAME_CENTS);
      expect(fit.nWindows).toBe(s.engine.n_windows);
      expect(fit.windowF0Hz).toHaveLength(s.engine.window_f0_hz.length);
      fit.windowF0Hz.forEach((f, i) => expect(Math.abs(cents(f, s.engine.window_f0_hz[i])), `window ${i}`).toBeLessThan(SAME_CENTS));
    });
  }
});

interface MeterCase { midi: number; f_et_hz: number; target_cents: number; f1_hz: number; tolerance_cents: number; piano: number; key_b: number | null }

// Target and meter agree (engine PIT-11): the same file and the same requirement as the engine's test_golden.py.
it('reads a treble tone placed where the Zweving curve wants it as on target', () => {
  const d = JSON.parse(readFileSync(`${GOLDEN}/target_meter.json`, 'utf8')) as { sample_rate: number; duration_s: number; decay_tau_s: number; cases: MeterCase[] };
  const off = d.cases.flatMap((c) => {
    const tone = Float64Array.from({ length: Math.round(d.duration_s * d.sample_rate) }, (_, i) => {
      const t = i / d.sample_rate;
      return 0.5 * Math.exp(-t / d.decay_tau_s) * Math.sin(2 * Math.PI * c.f1_hz * t);
    });
    const read = centsFromTarget(measurePitch(tone, d.sample_rate, c.f_et_hz, undefined, c.key_b), centsToHz(c.f_et_hz, c.target_cents));
    return read !== null && Math.abs(read) <= c.tolerance_cents ? [] : [{ midi: c.midi, piano: c.piano, keyB: c.key_b, read, allowed: c.tolerance_cents }];
  });
  expect(off).toEqual([]);
}, 60000);

describe('building blocks', () => {
  it('leaves the sigma of f0 unknown with too few windows', () => {
    const s = golden.signals[0];
    const { x, sr } = readWav(`${GOLDEN}/${s.file}`);
    const fit = measurePitch(x.subarray(0, Math.round(1.2 * sr)), sr, s.f_et_hz);
    expect(fit.status).toBe('ok');
    expect(fit.f0SigmaCents).toBeNull();
  });
  it('the margin of f0 is two sigma, and unknown is null, never 0', () => {
    expect(f0MarginCents(1.5)).toBe(3);
    for (const unknown of [null, 0, NaN, Infinity]) expect(f0MarginCents(unknown)).toBeNull();
  });
  it('does not measure silence or a segment that is too short', () => {
    expect(measurePitch(new Float64Array(44100), 44100, 440).status).toBe('not_measured');
    expect(measurePitch(new Float64Array(1000).fill(0.1), 44100, 440).status).toBe('not_measured');
  });
});
