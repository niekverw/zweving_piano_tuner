import React, { useRef } from 'react';
import { useElementSize } from '../../shared/useElementSize';
import { STRING_NAMES, type Step, type StringRole } from '../../shared/strings';
import type { Turn } from './tuneView';

/** Stroke of the string by role: what is done with it can be told without colour. */
const STRING_STROKE: Record<Exclude<StringRole, 'absent'>, { strokeWidth: number; strokeDasharray?: string }> = {
  tune: { strokeWidth: 7 },
  reference: { strokeWidth: 3 },
  muted: { strokeWidth: 2, strokeDasharray: '7 7' },
};

const PIN_Y = 36;
const NUT_Y = PIN_Y + 30;

/** One column: the pin, its string and what is on the string. Sizes are in px; only the length follows the box. */
const StringColumn: React.FC<{ x: number; height: number; role: StringRole; turn: Turn | null }> = ({ x, height, role, turn }) => {
  if (role === 'absent') return <circle cx={x} cy={PIN_Y} r={5} strokeWidth={1.5} />;
  const mid = (NUT_Y + height - 10) / 2;
  return (
    <g>
      <path d={`M${x} ${PIN_Y}V${height}`} {...STRING_STROKE[role]} />
      <circle cx={x} cy={PIN_Y} r={16} strokeWidth={2.5} fill="var(--pin-fill)" />
      <rect x={x - 6} y={PIN_Y - 6} width={12} height={12} strokeWidth={2} fill={role === 'tune' ? 'currentColor' : 'none'} />
      {role === 'muted' ? (
        <>
          <path d={`M${x - 26} ${mid - 25}h52l-8 50h-36z`} stroke="none" fill="var(--color-field-button)" />
          <text x={x} y={mid + 5} textAnchor="middle" stroke="none" fill="var(--color-on-field-button)" fontSize={15} fontWeight={700}>mute</text>
        </>
      ) : (
        <path d={`M${x - 13} ${mid - 30}q-8 30 0 60M${x + 13} ${mid - 30}q8 30 0 60`} strokeWidth={2.5} />
      )}
      {role === 'tune' && turn && (
        // Clockwise raises; the anticlockwise arrow is its mirror image.
        <g data-turn={turn} transform={`translate(${x} ${PIN_Y}) scale(${turn === 'clockwise' ? 1 : -1} 1)`} strokeWidth={5}>
          <path d="M-27 -12A30 30 0 0 1 25 -16" />
          <path d="M29 -32L27 -14L10 -18" />
        </g>
      )}
    </g>
  );
};

/** The strings of the note and the pin to turn, always in three equal columns. */
const StringDiagram: React.FC<{ roles: Step['roles']; turn: Turn | null; label: string }> = ({ roles, turn, label }) => {
  const box = useRef<HTMLDivElement>(null);
  const { width, height } = useElementSize(box);
  return (
    <div ref={box} className="relative flex-1 min-h-36">
      <svg role="img" aria-label={label} className="absolute inset-0 w-full h-full" viewBox={`0 0 ${width || 270} ${height || 200}`}
        fill="none" stroke="currentColor" strokeLinecap="round" strokeLinejoin="round">
        <path d={`M4 ${NUT_Y}H${(width || 270) - 4}`} strokeWidth={2} strokeDasharray="1 7" />
        {STRING_NAMES.map((name, i) => (
          <StringColumn key={name} x={((width || 270) * (2 * i + 1)) / 6} height={height || 200} role={roles[name]} turn={turn} />
        ))}
        <path d={`M4 ${(height || 200) - 10}H${(width || 270) - 4}`} strokeWidth={6} />
      </svg>
    </div>
  );
};

export default StringDiagram;
