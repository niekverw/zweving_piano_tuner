/**
 * The instruments under the field: a row of small live tiles, and one instrument open below them at a fixed height, so
 * neither a reading nor another choice moves anything. A tile and its instrument are the same drawing at two sizes. A
 * phone shows one in the place of the meter instead (PhoneMeter).
 */
import React, { useEffect, useId, useRef } from 'react';
import { INSTRUMENTS, useSettings } from '../../stores/settings';
import InfoTip from '../../components/InfoTip';
import { tabAfterKey } from '../../shared/tabKeys';
import { INSTRUMENT_TEXTS } from './howto/instrumentTexts';
import { useInstruments, type Sound } from './useInstruments';

const Instruments: React.FC<Sound> = (sound) => {
  const open = useSettings((s) => s.instrument);
  const set = useSettings((s) => s.set);
  const id = useId();
  const row = useRef<HTMLDivElement>(null);
  const parts = useInstruments(sound);

  // Where the tiles do not fit, their row scrolls sideways: bring the open one into sight, without moving the page.
  useEffect(() => {
    const tab = row.current?.querySelector<HTMLElement>('[aria-selected="true"]');
    if (row.current && tab) row.current.scrollLeft = tab.offsetLeft - (row.current.clientWidth - tab.offsetWidth) / 2;
  }, [open]);

  const onKeyDown = (e: React.KeyboardEvent) => {
    const name = tabAfterKey(e.key, INSTRUMENTS, open);
    if (!name) return;
    e.preventDefault();
    set('instrument', name);
    document.getElementById(`${id}-${name}`)?.focus({ preventScroll: true });
  };

  return (
    <section aria-label="Instruments" className="pt-2 pb-6">
      <div ref={row} role="tablist" aria-label="Instruments" onKeyDown={onKeyDown} className="tiles">
        {INSTRUMENTS.map((name) => (
          <button
            key={name} type="button" role="tab" id={`${id}-${name}`} aria-label={INSTRUMENT_TEXTS[name].name}
            aria-selected={open === name} aria-controls={`${id}-panel`} tabIndex={open === name ? 0 : -1}
            onClick={() => set('instrument', name)} className="tile"
          >
            <span className="flex justify-between gap-2 whitespace-nowrap leading-5">
              <b className="font-semibold">{INSTRUMENT_TEXTS[name].name}</b>
              <span aria-hidden="true" className="min-w-0 truncate text-sm text-ink-soft">{parts[name].value}</span>
            </span>
            <span aria-hidden="true" className="pointer-events-none relative block flex-1">{parts[name].tile()}</span>
          </button>
        ))}
      </div>
      <div role="tabpanel" id={`${id}-panel`} aria-labelledby={`${id}-${open}`} tabIndex={0} className="instrument-panel">
        <div className="relative h-full min-w-0 flex-1 overflow-y-auto">{parts[open].panel()}</div>
        <InfoTip label={`About ${INSTRUMENT_TEXTS[open].name}`} text={INSTRUMENT_TEXTS[open].about} />
      </div>
    </section>
  );
};

export default Instruments;
