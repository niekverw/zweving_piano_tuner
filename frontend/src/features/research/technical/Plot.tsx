import React from 'react';

type Point = readonly [number, number];
export interface Series { points: Point[]; as: 'line' | 'dots'; className: string; width: number; dash?: string }

interface PlotProps {
  /** What a screen reader hears: the message of the drawing. */
  label: string;
  title: string;
  height: number;
  y: { from: number; to: number; ticks: number[]; log?: boolean; format?: (v: number) => string };
  series: Series[];
  /** A dashed line across the plot at a place on the keyboard (half a key is between two), with its name beside it. */
  mark?: { at: number; name: string };
}

/** One key more on both sides, so that a dot on A0 or C8 is whole. */
const FIRST = 20, LAST = 109;
const FOOT = 24;
const OCTAVES = [1, 2, 3, 4, 5, 6, 7, 8];

/** Lines stop where keys are missing: a gap is not measured, not zero. Dots are lines without length, so that they stay round. */
function path({ points, as }: Series, at: (p: Point) => [string, string]): string {
  return points.map((p, i) => {
    const [x, y] = at(p);
    if (as === 'dots') return `M${x} ${y}h.001`;
    return `${i > 0 && p[0] - points[i - 1][0] <= 12 ? 'L' : 'M'}${x} ${y}`;
  }).join('');
}

/** Values over the keyboard. The plot stretches with the page and the text doesn't, so it reads the same on a phone. */
const Plot: React.FC<PlotProps> = ({ label, title, height, y, series, mark }) => {
  const scale = (v: number) => (y.log ? Math.log(v) : v);
  const down = (v: number) => ((scale(y.to) - scale(v)) / (scale(y.to) - scale(y.from))) * 100;
  const across = (midi: number) => ((midi - FIRST) / (LAST - FIRST)) * 100;
  const at = ([midi, v]: Point): [string, string] => [across(midi).toFixed(1), down(v).toFixed(1)];
  const inner = height - FOOT;
  const left = y.log ? 17 : 11; // room for the numbers of the axis, in percent of the width
  return (
    <div className="flex min-w-0 flex-col gap-1">
      <p className="text-sm font-medium">{title}</p>
      <svg role="img" aria-label={label} width="100%" height={height} className="text-xs">
        {y.ticks.map((v) => {
          const top = (down(v) / 100) * inner;
          return (
            <g key={v}>
              <line x1={`${left}%`} x2="100%" y1={top} y2={top} className={v === 0 ? 'stroke-line' : 'stroke-grid'} strokeWidth={1} strokeDasharray={v === 0 ? undefined : '1 4'} />
              <text x={`${left}%`} dx={-4} y={Math.min(Math.max(top + 4, 12), inner)} textAnchor="end" className="fill-ink-soft">{y.format ? y.format(v) : String(v).replace('-', '−')}</text>
            </g>
          );
        })}
        <svg x={`${left}%`} y={0} width={`${100 - left}%`} height={inner} viewBox="0 0 100 100" preserveAspectRatio="none">
          {series.map((s, i) => (
            <path key={i} d={path(s, at)} fill="none" className={s.className} strokeWidth={s.width} strokeDasharray={s.dash} strokeLinecap={s.as === 'dots' ? 'round' : 'butt'} strokeLinejoin="round" vectorEffect="non-scaling-stroke" />
          ))}
        </svg>
        <svg x={`${left}%`} y={0} width={`${100 - left}%`} height={height} overflow="visible">
          {mark && <>
            <line x1={`${across(mark.at)}%`} x2={`${across(mark.at)}%`} y1={0} y2={inner} className="stroke-ink-soft" strokeWidth={1} strokeDasharray="5 4" />
            <text x={`${across(mark.at)}%`} dx={6} y={12} className="fill-ink-soft">{mark.name}</text>
          </>}
          {OCTAVES.map((n) => <text key={n} x={`${across(12 * n + 12)}%`} y={height - 6} textAnchor={n === 8 ? 'end' : 'middle'} className="fill-ink-soft">C{n}</text>)}
        </svg>
      </svg>
    </div>
  );
};

export default Plot;

/** What a line or dot stands for, under or above the plots that share it. */
export const Legend: React.FC<{ of: (Omit<Series, 'points'> & { name: string })[] }> = ({ of }) => (
  <ul className="flex flex-wrap gap-x-5 gap-y-1 text-sm">
    {of.map(({ name, as, className, width, dash }) => (
      <li key={name} className="flex items-center gap-2">
        <svg aria-hidden="true" width={28} height={12} className="shrink-0">
          {as === 'dots'
            ? <path d="M5 6h.001M14 6h.001M23 6h.001" className={className} strokeWidth={width} strokeLinecap="round" />
            : <line x1={0} x2={28} y1={6} y2={6} className={className} strokeWidth={width} strokeDasharray={dash} />}
        </svg>
        {name}
      </li>
    ))}
  </ul>
);
