import React from 'react';
import { FALLBACK_STYLE, markerLines, type MethodStyle } from '../methods';

/**
 * A short piece of a method's line, with its width, dash and marker: ties a card, a row or a text to its curve.
 * In ink for the curve Tune follows (and one brought forward), in the curve grey for the others, as on the chart.
 * On a coloured ground, `--sample-ground` fills the hollow markers.
 */
export const LineSample: React.FC<{ method: MethodStyle | undefined; ink?: boolean; className?: string }> = ({ method, ink = false, className = '' }) => {
  const { width, dash, marker, markerFilled } = method ?? FALLBACK_STYLE;
  const color = ink ? 'var(--color-ink)' : 'var(--color-curve)';
  const path = markerLines(marker, 3.5)?.map((line) => `M${line.join('L')}${marker === 'plus' ? '' : 'Z'}`).join('');
  return (
    <svg width="34" height="14" viewBox="0 0 34 14" aria-hidden="true" className={`shrink-0 ${className}`}>
      <line x1="0" y1="7" x2="34" y2="7" strokeWidth={width} strokeDasharray={dash === 'none' ? undefined : dash} style={{ stroke: color }} />
      {marker !== 'none' && (
        <g transform="translate(17 7)" strokeWidth="1.5" style={{ stroke: color, fill: markerFilled ? color : 'var(--sample-ground, var(--color-page))' }}>
          {path ? <path d={path} /> : <circle r="3.5" />}
        </g>
      )}
    </svg>
  );
};
