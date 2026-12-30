import React from 'react';
import InfoTip from '../../components/InfoTip';
import Menu, { type MenuItem } from '../../components/Menu';
import { IconChevron } from '../../assets/icons';
import { INSTRUMENTS, METER_STYLES, useSettings, type Instrument } from '../../stores/settings';
import { INSTRUMENT_TEXTS, METER_NAMES } from './howto/instrumentTexts';
import { useInstruments, type Sound } from './useInstruments';

/** The meter's word when there is no reading. The verdict says it to a screen reader. */
const Message: React.FC<{ text: string | null; className?: string }> = ({ text, className = '' }) => text && <p aria-hidden="true" className={`meter-message ${className}`}>{text}</p>;

/** One instrument in the place of the meter. Only this one measures and draws. */
const Panel: React.FC<{ name: Instrument; sound: Sound }> = ({ name, sound }) => {
  const parts = useInstruments(sound, name)[name];
  // Without a microphone the loudness says so in the drawing itself.
  const silent = name === 'unison' && !sound.live.active;
  return (
    <div role="group" aria-label={INSTRUMENT_TEXTS[name].name} className="meter-panel" data-instrument={name}>
      <div className="relative h-full">
        {(parts.phone ?? parts.panel)()}
        <Message text={silent ? null : sound.view.meterMessage} />
      </div>
    </div>
  );
};

interface PhoneMeterProps {
  sound: Sound;
  /** The curve that is followed, in words. */
  curve: string | null;
  /** The meter itself, pointer or strobe. */
  children: React.ReactNode;
}

/** The meter on a phone, or an instrument in its place, with the button that chooses and the curve in use above it. */
const PhoneMeter: React.FC<PhoneMeterProps> = ({ sound, curve, children }) => {
  const instrument = useSettings((s) => s.phoneInstrument);
  const style = useSettings((s) => s.meterStyle);
  const set = useSettings((s) => s.set);
  const shown = instrument ? INSTRUMENT_TEXTS[instrument].name : METER_NAMES[style];
  const items: MenuItem[] = [
    ...METER_STYLES.map((s) => ({ label: METER_NAMES[s], checked: !instrument && s === style, onSelect: () => { set('meterStyle', s); set('phoneInstrument', null); } })),
    ...INSTRUMENTS.map((i) => ({ label: INSTRUMENT_TEXTS[i].name, checked: i === instrument, onSelect: () => set('phoneInstrument', i) })),
  ];
  return (
    <div className="phone-main phone-main-named">
      <div className="meter-row">
        <Menu label={`Meter: ${shown}`} items={items} align="left" triggerClass="meter-button" listClass="meter-list"
          trigger={<>{shown}<IconChevron size={16} className="rotate-90" /></>} />
        {instrument && <InfoTip label={`About ${shown}`} text={INSTRUMENT_TEXTS[instrument].about} />}
        <p className="meter-curve">{curve && `Tune to ${curve}`}</p>
      </div>
      <div className="relative min-h-0">
        {instrument ? <Panel name={instrument} sound={sound} /> : <>{children}{style === 'strobe' && <Message text={sound.view.meterMessage} className="meter-strobe-message" />}</>}
      </div>
    </div>
  );
};

export default PhoneMeter;
