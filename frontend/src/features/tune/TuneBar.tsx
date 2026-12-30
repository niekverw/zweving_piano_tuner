import React, { useId } from 'react';
import { Link } from 'react-router';
import { getMethod, MAIN_HEADING, OTHER_HEADING } from '../../methods';
import { signedCents } from '../../utils/cents';
import InfoTip from '../../components/InfoTip';
import Segmented from '../../components/Segmented';
import { StretchPresets } from '../../shared/StretchPresets';
import { choiceLabel, ET_ID, REFERENCE_ID, targetLine } from '../../shared/targetChoice';
import { usePhone } from '../../shared/usePhone';
import { METER_STYLES, useSettings } from '../../stores/settings';
import { METER_NAMES } from './howto/instrumentTexts';
import MicControls, { type Mic } from './MicControls';
import { pitchWords } from '../../shared/pianoPitch';
import type { TuneTarget } from './useTuneTarget';

/** What the chosen target is, said once in a tooltip: the method's own tag, or the words for the two plain targets. */
function aboutTarget(id: string | null): string | null {
  if (id === REFERENCE_ID) return 'This is the average of 16 grand pianos, not of this piano.';
  if (id === ET_ID) return 'This scale has no stretch and is the same on every piano.';
  return id === null ? null : getMethod(id)?.tag ?? null;
}

const METERS = METER_STYLES.map((value) => ({ value, label: METER_NAMES[value] }));

/**
 * The line under the field: what to tune to, how the meter is drawn, and the microphone. One line on a desktop, and
 * each part keeps its width, so picking another target or stretch moves nothing.
 */
const TuneBar: React.FC<{ target: TuneTarget; mic: Mic & { disabled?: boolean }; /** Where the curves are calculated. */ compareLink: string }> = ({ target, mic, compareLink }) => {
  const { active, pick, methodIds, loading, failed, stretch, cents, targetHz, a4 } = target;
  const pitch = pitchWords(a4);
  const meter = useSettings((s) => s.meterStyle);
  const set = useSettings((s) => s.set);
  const selectId = useId();
  const phone = usePhone();
  // The same two levels as on Compare; plain equal temperament goes with the choices that need no analysis.
  const recommended = methodIds.filter((id) => getMethod(id)?.recommended);
  const main = [...recommended, REFERENCE_ID, ET_ID];
  const others = methodIds.filter((id) => !recommended.includes(id));
  // The fit without its stretch: the switches beside the list say it.
  const option = (id: string) => <option key={id} value={id}>{choiceLabel(id)}</option>;
  const about = aboutTarget(active);
  const stretches = active === stretch.methodId && stretch.presets.length > 0;

  return (
    <div className="flex flex-wrap items-center gap-x-2 gap-y-2 max-sm:gap-y-4 border-b px-(--size-gutter) py-1 min-h-14 max-[1439px]:[&_.btn]:px-2 max-[1439px]:[&>select]:pl-2">
      <label htmlFor={selectId} className="font-semibold">Tune to</label>
      <select id={selectId} value={active ?? ''} onChange={(e) => pick(e.target.value)} className="w-44! max-w-full max-[1279px]:w-52! min-[1440px]:w-56!">
        {active === null && <option value="" disabled>Loading curves…</option>}
        <optgroup label={MAIN_HEADING}>{main.map(option)}</optgroup>
        {others.length > 0 && <optgroup label={OTHER_HEADING}>{others.map(option)}</optgroup>}
      </select>
      <span className="relative w-32 whitespace-nowrap min-[1440px]:w-34">
        {cents !== null && targetHz !== null ? targetLine(cents, targetHz, signedCents) : ''}
        {/* Under the target, so that it takes no width or height. */}
        {pitch && <span className="absolute left-0 top-full text-xs leading-4 text-ink-soft">{pitch}</span>}
      </span>
      {!loading && !failed && methodIds.length === 0
        ? <p className="text-sm text-ink-soft">No curves yet. <Link to={compareLink} className="text-link">Calculate them on Analyze</Link></p>
        : stretch.presets.length > 0 && (
          // Kept in place when it does not apply; what the target is then stands there.
          <div className="relative">
            <div className={stretches ? '' : 'invisible max-sm:hidden'}>
              <StretchPresets presets={stretch.presets} value={stretch.current} onChange={(n) => { void stretch.select(n); }}
                evenBass={stretch.evenBass} onEvenBass={(on) => { void stretch.setEvenBass(on); }} />
            </div>
            {!stretches && about && <span className="sm:absolute sm:left-0 sm:top-2"><InfoTip text={about} label="About this target" /></span>}
          </div>
        )}
      {failed && <p role="alert">The curves couldn’t be loaded.</p>}
      <div className={`flex flex-wrap items-center gap-2 ${phone ? '' : 'ml-auto'}`}>
        {/* On a phone it is chosen at the meter (PhoneMeter). */}
        {!phone && <Segmented label="Meter style" hideLabel options={METERS} value={meter} onChange={(v) => set('meterStyle', v)} />}
        <MicControls {...mic} />
      </div>
    </div>
  );
};

export default TuneBar;
