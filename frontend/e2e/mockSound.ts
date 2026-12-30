/**
 * A microphone that hears generated piano-like notes: getUserMedia is replaced in the page, so the real detector, engine
 * fit and meters run on a sound the test chooses. Nothing is recorded or sent anywhere.
 */
import type { Page } from '@playwright/test';
import { mockApi, piano, stretchRuns } from './mockApi';

/** The fields of a measurement that these tests do not care about, as the server sends them when there is no value. */
export const REST = Object.fromEntries([
  'f0_et_hz', 'B_joint', 'f0_hz_joint', 'snr_db', 'onset_s', 'duration_s', 'pyin_voiced_ratio', 'fft_peak_hz', 'noise_floor_db', 'decay_tau_s',
  'spectral_centroid_hz', 'stretch_factor', 'algorithm_f0', 'algorithm_B', 'error_message', 'out_of_date',
].map((k) => [k, null]));

/** One string: its model fundamental in Hz. An empty list is silence. */
export type Strings = number[];

const B = 0.0004;
/** The target of a note under the mocked Zweving curve (mockApi's stretchRuns). */
export const targetHz = (midi: number) => {
  const x = (midi - 69) / 24;
  return 440 * 2 ** ((midi - 69) / 12) * 2 ** ((x * Math.abs(x) * 6 + (midi - 69) / 30) / 1200);
};
export const centsOff = (midi: number, cents: number) => targetHz(midi) * 2 ** (cents / 1200);

/** The microphone hears what `play` and `strike` sound. Before the page opens. */
export const fakeMic = (page: Page) =>
  page.addInitScript(({ B }) => {
    let ctx: AudioContext | null = null;
    let master: GainNode | null = null;
    let playing: OscillatorNode[] = [];
    const setup = () => {
      if (ctx) return;
      ctx = new AudioContext();
      master = ctx.createGain();
    };
    // A new stream each time: the app stops the track of the one it closes.
    // On the prototype: WebKit may make a new mediaDevices object, without what was put on the old one.
    MediaDevices.prototype.getUserMedia = async () => {
      setup();
      // WebKit starts a context only after a tap.
      void ctx!.resume();
      const out = ctx!.createMediaStreamDestination();
      master!.connect(out);
      return out.stream;
    };
    (window as unknown as { play: (strings: number[], partials: number) => void }).play = (strings, partials) => {
      setup();
      playing.forEach((o) => o.stop());
      playing = strings.flatMap((f0) => Array.from({ length: partials }, (_, i) => i + 1).map((n) => {
        const osc = ctx!.createOscillator();
        const gain = ctx!.createGain();
        osc.frequency.value = n * f0 * Math.sqrt(1 + B * n * n);
        gain.gain.value = 0.25 / n / strings.length;
        osc.connect(gain).connect(master!);
        osc.start();
        return osc;
      }));
    };
    // As a hammer does: the note starts at once, dies away (higher partials first) and rings on over what still sounds.
    (window as unknown as { strike: (f0: number, seconds: number) => void }).strike = (f0, seconds) => {
      setup();
      const now = ctx!.currentTime;
      for (let n = 1; n <= 8; n++) {
        const osc = ctx!.createOscillator();
        const gain = ctx!.createGain();
        osc.frequency.value = n * f0 * Math.sqrt(1 + B * n * n);
        gain.gain.setValueAtTime(0.25 / n, now);
        gain.gain.setTargetAtTime(0, now, seconds / Math.sqrt(n));
        osc.connect(gain).connect(master!);
        osc.start();
      }
    };
  }, { B });

/** Piano 1 has a good recording of these notes, each at its target. */
export async function mockNotes(page: Page, notes: () => number[]) {
  await page.route(/\/1\/recordings$/, (route) => route.fulfill({ json: notes().map((n) => ({ id: n, midi_note: n, updated_at: '2026-01-02T09:00:00' })) }));
  await page.route(/\/1\/analysis$/, (route) => route.fulfill({
    json: notes().map((n) => {
      const f0 = targetHz(n);
      return {
        ...REST, recording_id: n, f0_hz: f0, B, cents_deviation: 1200 * Math.log2(f0 / (440 * 2 ** ((n - 69) / 12))),
        f0_margin_cents: null, f0_estimated: false,
        partials_hz: [1, 2, 3, 4, 5, 6, 7, 8].map((k) => k * f0 * Math.sqrt(1 + B * k * k)),
      };
    }),
  }));
}

/**
 * A piano with singles up to `singles` and pairs up to `pairs` (null: its strings were never confirmed), every note
 * measured, and the fake microphone. Returns the mock's state.
 */
export async function mockTune(page: Page, borders: { singles: number; pairs: number } | null = { singles: 28, pairs: 44 }) {
  await fakeMic(page);
  const notes = Array.from({ length: 88 }, (_, i) => 21 + i);
  const state = await mockApi(page, {
    pianos: [{ ...piano(1, { name: 'Demo grand', recorded_count: 88 }), ...(borders && { single_string_max: borders.singles, double_string_max: borders.pairs }) }],
    statuses: { 1: Object.fromEntries(notes.map((n) => [String(n), 'done'])) },
    runs: { 1: stretchRuns() },
  });
  await mockNotes(page, () => notes);
  return state;
}

/** Sound these strings from now on, each with `partials` overtones. */
export const play = (page: Page, strings: Strings, partials = 8) =>
  page.evaluate(([s, n]) => (window as unknown as { play: (strings: number[], partials: number) => void }).play(s, n), [strings, partials] as const);

/** Strike a key: one string that dies away by a factor e in `seconds`, over whatever still rings. */
export const strike = (page: Page, f0: number, seconds = 3) =>
  page.evaluate(([f, s]) => (window as unknown as { strike: (f0: number, seconds: number) => void }).strike(f, s), [f0, seconds] as const);
