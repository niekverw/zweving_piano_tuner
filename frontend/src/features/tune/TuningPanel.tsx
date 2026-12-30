import React, { useEffect, useState } from 'react';
import { useSessionStore } from '../../stores/session';
import type { AudioEngine } from '../../audio/audioEngine';
import { useTunePage, useShownView, type TunePageModel } from './useTunePage';
import TuneField from './TuneField';
import TuneBar from './TuneBar';
import { useGuideOptions } from './useGuideOptions';
import Instruments from './Instruments';
import type { Sound } from './useInstruments';
import type { Mic } from './MicControls';
import InPhoneMenu from '../../components/InPhoneMenu';
import { usePhone, useWide } from '../../shared/usePhone';
import { usePhoneSheet } from '../../stores/phoneSheet';
import { useHelp } from '../../shared/useHelp';
import { usePianoDialog } from '../../stores/pianoDialog';
import { useSettingsPanel } from '../../stores/settingsPanel';

type Props = Mic & { engine: AudioEngine | null };

/** The field and the instruments of one position, drawn from one view. */
const Position: React.FC<Props & { model: TunePageModel; now: NonNullable<TunePageModel['now']> }> = ({ model, now, engine, ...mic }) => {
  const { guide, key, target, live, analyser, loudness, marking } = model;
  const setSelectedMidi = useSessionStore((s) => s.setSelectedMidi);
  const refreshPiano = useSessionStore((s) => s.refreshPiano);
  const [deaf, setDeaf] = useState(false);
  const { view, cents } = useShownView(now, key, deaf);
  const piano = useSessionStore((s) => s.currentSession);
  const { open: dialog, show } = usePianoDialog();
  const askStrings = () => { if (piano) show({ kind: 'strings', piano }); };
  // About strings that nobody has confirmed the piano's own user is asked once per visit of the guide.
  // eslint-disable-next-line react-hooks/exhaustive-deps
  useEffect(() => { if (guide.assumed && piano?.mine) askStrings(); }, []);
  const { open: help } = useHelp();
  const phone = usePhone();
  const { open: sheet } = usePhoneSheet();
  // Beside the page Settings covers nothing.
  const beside = useWide();
  const covered = useSettingsPanel((s) => s.open !== null) && !beside;
  useGuideOptions({ view, stringKey: key, engine, playback: live.isPlaying, paused: help !== null || dialog !== null || sheet !== null || covered, marked: marking.marked, mark: marking.markReading, setDeaf });

  const bar = <TuneBar target={target} mic={{ ...mic, disabled: live.isPlaying }} compareLink={`/pianos/${piano?.id}/analysis?note=${view.step.midi}`} />;
  const sound: Sound = { midi: view.step.midi, resetKey: key, engine, analyser, loudness, live, target, view };

  return (
    <>
      <TuneField view={view} cents={cents} frozen={deaf} resetKey={key} guide={guide} target={target} marking={marking} onSwitch={setSelectedMidi} onStrings={askStrings} onReload={() => { void refreshPiano(); }} mic={mic} sound={sound} />
      {phone ? <InPhoneMenu><div className="-mx-5 [--size-gutter:20px]">{bar}</div></InPhoneMenu> : <>{bar}{mic.error && <p role="alert" className="px-(--size-gutter) py-2 font-semibold">{mic.error}</p>}<Instruments {...sound} /></>}
    </>
  );
};

/** The Tune page: the string being tuned in the field, the target under it, then the instruments; on a phone those take the meter's place. */
const TuningPanel: React.FC<Props> = (props) => {
  const model = useTunePage(props.engine, props.isRunning);
  if (!model.now) return <p className="px-(--size-gutter) py-6 text-ink-soft">Loading the guide…</p>;
  return <Position {...props} model={model} now={model.now} />;
};

export default TuningPanel;
