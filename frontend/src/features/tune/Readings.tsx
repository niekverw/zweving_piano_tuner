import React from 'react';
import { useSessionStore } from '../../stores/session';
import { freqToMidi, midiToEtFreq, midiToNoteName } from '../../utils/midi';
import { centsWords } from '../../shared/centsWords';
import { atPitch, usePianoA4 } from '../../shared/pianoPitch';
import type { LiveTuning } from './useLiveTuning';

/** One row: the name, and the value with its unit in a column of its own, so nothing moves when the digits change. */
const Value: React.FC<{ label: string; title?: string; unit?: string; children: React.ReactNode }> = ({ label, title, unit, children }) => (
  <div className="flex gap-1 whitespace-nowrap">
    <dt className="min-w-0 flex-1 truncate text-ink-soft" title={title}>{label}</dt>
    <dd className="flex gap-1 text-right">{children}<span className="w-5 text-left text-ink-soft">{unit}</span></dd>
  </div>
);

/** "≈ +12.3 ± 4", as on Record. */
function words(r: Parameters<typeof centsWords>[0]): string | null {
  const w = centsWords(r);
  return w && [r.f0_estimated ? '≈' : null, w.value, w.margin].filter(Boolean).join(' ');
}

/** What the fit measures, in cents from the target; null while there is nothing to go by. */
export function fitWords({ partialCents, measuredShown, fit }: LiveTuning): string | null {
  return measuredShown && partialCents !== null && fit
    ? words({ cents_deviation: partialCents, f0_margin_cents: fit.marginCents, f0_estimated: fit.estimated })
    : null;
}

/** Every figure behind the reading: pitch, note, engine fit. */
const Readings: React.FC<{ midi: number; live: LiveTuning; targetHz: number | null }> = ({ midi, live, targetHz }) => {
  const recorded = useSessionStore((s) => s.analysisResults[midi]);
  const { shown, hearing, measuredShown, enginePitch, fit } = live;
  const a4 = usePianoA4();
  const measured = fitWords(live);

  return (
    <dl className="text-sm leading-4.5">
      <Value label="Pitch heard" unit="Hz">{shown.f0?.toFixed(1) ?? '—'}</Value>
      <Value label="Target pitch" unit="Hz">{targetHz?.toFixed(1) ?? '—'}</Value>
      <Value label="Equal-temperament pitch" unit="Hz">{midiToEtFreq(midi, a4).toFixed(1)}</Value>
      <Value label="Note heard">{shown.f0 !== null ? midiToNoteName(freqToMidi(shown.f0, a4)) : '—'}</Value>
      <Value label="Confidence" unit="%">{hearing ? (shown.confidence * 100).toFixed(0) : '—'}</Value>
      <Value label="When recorded, from ET" unit="¢" title="Cents from equal temperament, the plain scale without stretch">{(recorded && words(atPitch(recorded, a4))) ?? '—'}</Value>
      <Value label={measured && fit?.estimated ? 'Estimated from partials' : 'Measured from partials'} unit="¢" title="Cents from the target, measured from the partials of the last 2 seconds">
        {measured ?? '—'}
      </Value>
      <Value label="Partials used">{measuredShown && enginePitch ? enginePitch.nPartials : '—'}</Value>
      {live.isPlaying && <Value label="Source">playback</Value>}
    </dl>
  );
};

export default Readings;
