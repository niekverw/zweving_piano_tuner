import React from 'react';
import InfoTip from '../components/InfoTip';
import Segmented from '../components/Segmented';
import Tick from '../components/Tick';
import type { ProfileInfo } from '../types';
import { presetWords } from './profiles';

const EVEN_TITLE = 'On some pianos the curve has a small step where the type of string changes. Without Even bass, that step comes back one and two octaves lower. With it, that doesn’t happen, but the octaves there fit a little less well.';
const WIDE_TIP = 'On a grand with long bass strings, try Wide: the three tuned grands we measured come closer to it in the lowest notes.';

/**
 * How much the curve stretches: one segment per preset, each with its description as the tooltip.
 * With `evenBass`, a tick beside it that goes with every preset.
 * Does nothing but show and report the pick.
 */
export const StretchPresets: React.FC<{
  presets: readonly ProfileInfo[];
  value: string;
  onChange: (name: string) => void;
  disabled?: boolean;
  /** Why the control is disabled: shown as the tooltip instead of the preset's description. */
  disabledReason?: string;
  /** State of the even-bass switch; undefined hides it. */
  evenBass?: boolean;
  onEvenBass?: (on: boolean) => void;
}> = ({ presets, value, onChange, disabled = false, disabledReason, evenBass, onEvenBass }) => (
  <div className="flex flex-wrap items-center gap-x-2 gap-y-4">
    <Segmented
      label="Stretch"
      options={presets.map((p) => { const w = presetWords(p); return { value: p.name, label: w.label, title: disabledReason ?? w.line }; })}
      value={value}
      onChange={onChange}
      disabled={disabled}
    />
    {/* Kept together: on a narrow screen the tip must not stand alone on a line. */}
    <span className="flex items-center gap-2">
    {evenBass !== undefined && (
      <Tick
        on={evenBass}
        className="sm:ml-3"
        disabled={disabled}
        onClick={() => onEvenBass?.(!evenBass)}
        title={disabledReason ?? EVEN_TITLE}
      >
        Even bass
      </Tick>
    )}
    <InfoTip
      label="About the stretch"
      text={(
        <span className="flex flex-col gap-1">
          <span>How much wider than double you want the octaves to be.</span>
          {presets.map((p) => { const w = presetWords(p); return <span key={p.name}><span className="text-ink">{w.label}:</span> {w.line}</span>; })}
          <span>{WIDE_TIP}</span>
          {evenBass !== undefined && <span><span className="text-ink">Even bass:</span> {EVEN_TITLE}</span>}
        </span>
      )}
    />
    </span>
  </div>
);
