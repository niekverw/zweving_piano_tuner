import React, { useRef } from 'react';

interface SegmentedOption<T extends string> {
  value: T;
  label: string;
  title?: string;
}

interface SegmentedProps<T extends string> {
  /** Names the group; also printed before it unless `hideLabel`. */
  label: string;
  options: readonly SegmentedOption<T>[];
  value: T;
  onChange: (value: T) => void;
  disabled?: boolean;
  hideLabel?: boolean;
  /** As wide as its place, up to a limit; the segments share the room. For a long row on a phone. */
  fill?: boolean;
}

const STEP: Record<string, number> = { ArrowLeft: -1, ArrowUp: -1, ArrowRight: 1, ArrowDown: 1 };

/** A segmented control: one choice out of a few, drawn as joined buttons. Arrow keys move the choice. */
function Segmented<T extends string>({ label, options, value, onChange, disabled = false, hideLabel = false, fill = false }: SegmentedProps<T>) {
  const buttons = useRef<(HTMLButtonElement | null)[]>([]);
  // With no matching value the first segment still takes the Tab stop.
  const current = Math.max(0, options.findIndex((o) => o.value === value));

  const onKeyDown = (e: React.KeyboardEvent) => {
    const step = STEP[e.key];
    if (step === undefined || disabled) return;
    e.preventDefault();
    e.stopPropagation();
    const next = (current + step + options.length) % options.length;
    buttons.current[next]?.focus();
    onChange(options[next].value);
  };

  return (
    <div className={`flex items-center gap-2 ${fill ? 'w-full' : ''}`}>
      {!hideLabel && <span className="font-semibold shrink-0" aria-hidden="true">{label}</span>}
      <div role="radiogroup" aria-label={label} className={`seg ${fill ? 'seg-fill' : ''}`} onKeyDown={onKeyDown}>
        {options.map((o, i) => (
          <button
            key={o.value}
            ref={(el) => { buttons.current[i] = el; }}
            type="button"
            role="radio"
            aria-checked={o.value === value}
            tabIndex={i === current ? 0 : -1}
            title={o.title}
            disabled={disabled}
            onClick={() => onChange(o.value)}
            className="seg-option"
          >
            {o.label}
          </button>
        ))}
      </div>
    </div>
  );
}

export default Segmented;
