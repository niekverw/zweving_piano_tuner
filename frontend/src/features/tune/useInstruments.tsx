/**
 * The five instruments, ready to be drawn: as a tile, as a panel, and on a phone. The measuring is here or above, never in
 * what is drawn: on a desktop opening another one loses no history.
 */
import React, { useMemo, type RefObject } from 'react';
import { useSessionStore } from '../../stores/session';
import type { Instrument } from '../../stores/settings';
import { useAnalyserNode } from '../../audio/useAnalyserNode';
import type { AudioEngine } from '../../audio/audioEngine';
import BeatRates, { BeatRatesLine, BeatRatesTable, useBeatTable } from './BeatRates';
import LoudnessCanvas from './LoudnessCanvas';
import PeakMeterCanvas from './PeakMeterCanvas';
import Readings, { fitWords } from './Readings';
import FftCanvas from './FftCanvas';
import PartialZoomStrip from './PartialZoomStrip';
import { goalSentence } from './guide/words';
import { isUnisonStep } from '../../shared/strings';
import { targetPartialsHz } from './partialCents';
import { partialHz } from './beatRates';
import { keyB } from './keyB';
import { useThrottledValue } from './useThrottledValue';
import type { LoudnessSample } from './useLoudness';
import type { LiveTuning } from './useLiveTuning';
import type { TuneTarget } from './useTuneTarget';
import type { HeldView } from './verdictHold';

/** What the instruments listen to and draw. */
export interface Sound {
  midi: number;
  resetKey: string;
  engine: AudioEngine | null;
  /** The large FFT (about 1.3 Hz per bin) of the peak meter and the beat traces. */
  analyser: AnalyserNode | null;
  loudness: RefObject<LoudnessSample[]>;
  live: LiveTuning;
  target: TuneTarget;
  view: HeldView;
}

interface Parts {
  /** The one live value in the tile's corner. */
  value: string;
  tile: () => React.ReactNode;
  panel: () => React.ReactNode;
  /** In the place of the meter on a phone, where the panel does not fit. */
  phone?: () => React.ReactNode;
}

/** `only`: the one instrument in sight, on a phone. The others then measure nothing. */
export function useInstruments({ midi, resetKey, engine, analyser, loudness, live, target, view }: Sound, only?: Instrument): Record<Instrument, Parts> {
  const { active } = live;
  const table = useBeatTable(midi, only === undefined || only === 'intervals' ? analyser : null, resetKey, target);
  const spectrum = useAnalyserNode(only === undefined || only === 'spectrum' || only === 'partials' ? engine : null, 32768, 0.75);
  // Of a note without a recording: where the stiffness line of this piano puts them.
  const recordedPartials = useSessionStore((s) => s.analysisResults[midi]?.partials_hz ?? null);
  const runs = useSessionStore((s) => s.tuningRuns);
  const stored = useMemo(() => {
    const b = keyB(midi, runs, null);
    return recordedPartials ?? (b === null || target.targetHz === null ? null : Array.from({ length: 8 }, (_, i) => partialHz(target.targetHz!, b, i + 1)));
  }, [midi, recordedPartials, runs, target.targetHz]);
  // Where the partials should be at the target (else where they were when recorded).
  const expected = useMemo(() => (stored && target.targetHz ? targetPartialsHz(stored, target.targetHz) : stored), [stored, target.targetHz]);
  // Digits refresh about 4 times a second.
  const heard = useThrottledValue(live.reading.f0);
  const fit = useThrottledValue(fitWords(live));

  const peak = (compact: boolean) => (
    <PeakMeterCanvas
      analyser={active ? analyser : null} targetHz={target.targetHz} liveCents={view.meterCents} partialCents={view.partialMarkerCents}
      inTune={view.field === 'inTune' && !view.pending} muted={view.marker === 'dashed'} compact={compact}
    />
  );
  const zooms = (compact: boolean) => (
    <PartialZoomStrip analyser={active ? spectrum : null} storedPartialsHz={stored} targetHz={target.targetHz} f0Hz={live.reading.f0} compact={compact} />
  );
  const fft = (compact: boolean, sparse = false) => <FftCanvas analyser={active ? spectrum : null} partialsHz={expected} compact={compact} sparse={sparse} />;

  const goal = goalSentence(view.step);

  return {
    unison: {
      value: isUnisonStep(view.step) ? 'two strings' : 'one string',
      tile: () => <LoudnessCanvas loudness={loudness} active={active} compact />,
      panel: () => (
        <div className="flex h-full flex-col">
          <div className="relative min-h-0 flex-1"><LoudnessCanvas loudness={loudness} active={active} label="Loudness over the last 10 seconds" /></div>
          {goal && <p className="pt-1 text-xs md:text-sm">{goal}</p>}
        </div>
      ),
    },
    intervals: {
      value: 'per second',
      tile: () => <BeatRatesLine table={table} active={active} heard={live.measuredShown} />,
      panel: () => <BeatRates midi={midi} table={table} active={active} heard={live.measuredShown} traces={{ envelopes: table.envelopes, loudness }} />,
      phone: () => (table.why ? <p className="p-2 text-sm">{table.why}</p> : <BeatRatesTable midi={midi} table={table} active={active} heard={live.measuredShown} />),
    },
    partials: { value: fit === null ? '—' : `${fit} ¢`, tile: () => zooms(true), panel: () => zooms(false) },
    peak: {
      value: heard === null ? '—' : `${heard.toFixed(1)} Hz`,
      tile: () => peak(true),
      panel: () => (
        <div className="grid h-full gap-x-(--size-gap) gap-y-2 max-md:grid-rows-[5rem_auto] md:grid-cols-[minmax(0,1fr)_18rem]">
          <div className="relative">{peak(false)}</div>
          <Readings midi={midi} live={live} targetHz={target.targetHz} />
        </div>
      ),
      phone: () => <>{peak(false)}{heard !== null && <span className="meter-value">{heard.toFixed(1)} Hz</span>}</>,
    },
    spectrum: { value: 'Hz', tile: () => fft(true), panel: () => fft(false), phone: () => fft(false, true) },
  };
}
