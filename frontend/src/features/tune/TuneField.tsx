import React from 'react';
import Field, { type FieldState } from '../../components/Field';
import { useSettings } from '../../stores/settings';
import { midiToNoteName } from '../../utils/midi';
import { ET_ID, followedCurveName } from '../../shared/targetChoice';
import { PhoneCorner } from '../../components/PhoneCorner';
import { usePhone } from '../../shared/usePhone';
import { pitchWords } from '../../shared/pianoPitch';
import GuideColumn from './GuideColumn';
import PhoneHead from './PhoneHead';
import PhoneMeter from './PhoneMeter';
import type { Sound } from './useInstruments';
import type { Mic } from './MicControls';
import GuideBar from './GuideBar';
import TrailMeter from './TrailMeter';
import StrobeMeter from './StrobeMeter';
import Readout from './Readout';
import { muteSentence } from './guide/words';
import type { useGuidePosition } from './guide/useGuidePosition';
import type { TuneTarget } from './useTuneTarget';
import type { useMarking } from './useMarking';
import type { Field as ViewField } from './tuneView';
import type { HeldView } from './verdictHold';

const STATE: Record<ViewField, FieldState> = { act: 'act', wait: 'wait', inTune: 'good' };

interface TuneFieldProps {
  view: HeldView;
  cents: number | null;
  /** The number is kept from before the app's own sound. */
  frozen: boolean;
  resetKey: string;
  guide: ReturnType<typeof useGuidePosition>;
  target: TuneTarget;
  marking: ReturnType<typeof useMarking>;
  onSwitch: (midi: number) => void;
  onReload: () => void;
  /** Opens the question how many strings each note has. */
  onStrings: () => void;
  mic: Mic;
  /** For the instruments that take the meter's place on a phone. */
  sound: Sound;
}

/**
 * The string being tuned: what to work on, the meter, and what to do. On a phone the same parts fill the screen, upright
 * in one column and on its side in three (.phone-grid).
 */
const TuneField: React.FC<TuneFieldProps> = ({ view, cents, frozen, resetKey, guide, target, marking, onSwitch, onReload, onStrings, mic, sound }) => {
  const mode = useSettings((s) => s.meterStyle);
  const phone = usePhone();
  // Desktop says it beside the drawing.
  const origin = target.fromDoubtful ? 'This target comes from a doubtful recording.' : target.calculated ? 'The target is calculated, not recorded.' : null;
  const mute = [muteSentence(view.step), origin].filter(Boolean).join(' ');
  // On a phone the choice itself is under "...", so the field says which curve is followed.
  const { active, stretch } = target;
  const curve = active === null ? null : [followedCurveName(active, stretch), pitchWords(target.a4)].filter(Boolean).join(', ');
  // A frame belongs to the verdict: without one (pending) the field keeps only its colour.
  const state = STATE[view.field];
  const meter = mode === 'strobe' ? <StrobeMeter key={resetKey} view={view} /> : <TrailMeter view={view} resetKey={resetKey} />;
  return (
    <Field state={state} data-frame={view.frame} aria-label="The string being tuned" className={`tune-field @container ${phone ? 'one-screen' : ''}`}>
      <div className={phone ? 'phone-grid' : 'tune-grid'}>
        {phone ? <PhoneHead step={view.step} marked={marking.marked} turn={view.turn} onChooseString={guide.chooseString} /> : <GuideColumn step={view.step} assumed={guide.assumed} marked={marking.marked} origin={origin} turn={view.turn} onChooseString={guide.chooseString} onStrings={onStrings} />}
        {phone ? <PhoneMeter sound={sound} curve={curve}>{meter}</PhoneMeter> : <div className="relative min-w-0 min-h-64">{meter}</div>}
        <div className={phone ? 'contents' : 'flex min-w-0 flex-col'}>
          <Readout view={view} cents={cents} instead={phone ? mute : null}>
            {view.switchToMidi !== null && (
              <button type="button" className="btn shrink-0" onClick={() => onSwitch(view.switchToMidi!)}>
                Switch to {midiToNoteName(view.switchToMidi)}
              </button>
            )}
            {target.noTarget && target.active !== ET_ID && (
              <button type="button" className="btn shrink-0" onClick={() => target.pick(ET_ID)}>Use equal temperament</button>
            )}
            {target.failed && (
              <button type="button" className="btn shrink-0" onClick={onReload}>Load curves again</button>
            )}
          </Readout>
          <GuideBar status={marking.status(cents === null ? null : { weak: view.numberWeak, frozen })} onBack={guide.back} onNext={guide.next} marking={marking} continueMidi={guide.continueMidi} onContinue={guide.resume} finished={guide.finished} mic={phone ? mic : undefined} />
        </div>
        {phone && <PhoneCorner />}
      </div>
    </Field>
  );
};

export default TuneField;
