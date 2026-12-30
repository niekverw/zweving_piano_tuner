import React, { useMemo, useRef } from 'react';
import type { Instrument } from '../../../stores/settings';
import { BeatRatesTable } from '../BeatRates';
import FftCanvas from '../FftCanvas';
import LoudnessCanvas from '../LoudnessCanvas';
import PartialZoomStrip from '../PartialZoomStrip';
import PeakMeterCanvas from '../PeakMeterCanvas';
import { beatTableWith, EXAMPLE_HZ, EXAMPLE_MIDI, EXAMPLE_PARTIALS, loudnessOf, spectrumAt } from './examples';

/** How far off the string of each "not good" picture is, in cents. */
const OFF = { partials: -13, peak: -32, spectrum: 600 };

const Loudness: React.FC<{ good: boolean }> = ({ good }) => {
  const samples = useRef(loudnessOf(good ? 0 : 0.7));
  return <LoudnessCanvas loudness={samples} active still />;
};

const Spectral: React.FC<{ of: keyof typeof OFF; good: boolean }> = ({ of, good }) => {
  const cents = good ? 0 : OFF[of];
  const source = useMemo(() => spectrumAt(cents), [cents]);
  if (of === 'spectrum') return <FftCanvas analyser={source} partialsHz={EXAMPLE_PARTIALS} still />;
  if (of === 'peak') return <PeakMeterCanvas analyser={source} targetHz={EXAMPLE_HZ} liveCents={cents} partialCents={cents} inTune={good} still />;
  return <PartialZoomStrip analyser={source} storedPartialsHz={EXAMPLE_PARTIALS} targetHz={EXAMPLE_HZ} f0Hz={EXAMPLE_HZ} compact still />;
};

/** An instrument as it looks when all is well, and when it is not. */
const InstrumentExample: React.FC<{ instrument: Instrument; good: boolean }> = ({ instrument, good }) => (
  <div aria-hidden="true" className={`relative ${instrument === 'intervals' ? '' : 'h-28'}`}>
    {instrument === 'intervals'
      ? <BeatRatesTable midi={EXAMPLE_MIDI} table={beatTableWith((hz) => (good ? hz * 0.97 : hz * 0.4))} active heard />
      : instrument === 'unison' ? <Loudness good={good} /> : <Spectral of={instrument} good={good} />}
  </div>
);

export default InstrumentExample;
