import React from 'react';
import { AT_LIMIT_SENTENCE, STATUS_SENTENCE } from '../../shared/runNotes';
import { KIND_DASH } from './chartMath';

type Kind = keyof typeof KIND_DASH | 'used' | 'gap' | 'limit' | 'clip' | 'anomaly' | 'dot' | 'hollow' | 'bang' | 'line' | 'dotted' | 'tall' | 'small';

/** The marks of the curves, of the dots on top of them, and of the stiffness graph, and what each means. */
const CURVES: { kind: Kind; label: string }[] = [
  { kind: 'used', label: STATUS_SENTENCE.used },
  { kind: 'filled', label: STATUS_SENTENCE.filled },
  { kind: 'stored_b', label: STATUS_SENTENCE.stored_b },
  { kind: 'model_only', label: STATUS_SENTENCE.model_only },
  { kind: 'extrapolated', label: STATUS_SENTENCE.extrapolated },
  { kind: 'gap', label: 'Left out, or the method doesn’t reach this note' },
  { kind: 'limit', label: AT_LIMIT_SENTENCE },
  { kind: 'clip', label: 'Outside the chart' },
  { kind: 'anomaly', label: 'Far from the stiffness line' },
];

const RECORDED: { kind: Kind; label: string }[] = [
  { kind: 'dot', label: 'Measured' },
  { kind: 'hollow', label: 'Estimated' },
  { kind: 'bang', label: 'Doubtful' },
  { kind: 'clip', label: 'Outside the chart' },
];

const STIFFNESS: { kind: Kind; label: string }[] = [
  { kind: 'dot', label: 'Measured stiffness' },
  { kind: 'bang', label: 'Doubtful recording' },
  { kind: 'line', label: 'Stiffness line of this piano' },
  { kind: 'dotted', label: 'The same line, where nothing was measured' },
  { kind: 'anomaly', label: 'Far from the stiffness line' },
  { kind: 'clip', label: 'Outside the chart' },
];

const AGAINST: { kind: Kind; label: string }[] = [
  { kind: 'dot', label: 'Measured' },
  { kind: 'tall', label: 'Two strings differ: the taller, the more' },
  { kind: 'small', label: 'Estimated or doubtful: don’t rely on it' },
  { kind: 'clip', label: 'Outside the chart' },
];

const SETS = {
  curves: { name: 'Chart marks', marks: CURVES },
  recorded: { name: 'Marks of the recordings', marks: RECORDED },
  stiffness: { name: 'Chart marks', marks: STIFFNESS },
  against: { name: 'Chart marks', marks: AGAINST },
};

const Mark: React.FC<{ kind: Kind }> = ({ kind }) => {
  const dash = kind in KIND_DASH ? KIND_DASH[kind as keyof typeof KIND_DASH].join(' ') : undefined;
  return (
    <svg width="28" height="12" aria-hidden="true" className="shrink-0" stroke="currentColor" fill="currentColor" strokeWidth="1.25">
      {(dash || kind === 'used') && <><line x1="0" y1="6" x2="28" y2="6" strokeWidth="1.5" strokeDasharray={dash} /><circle cx="14" cy="6" r="3" style={dash ? { fill: 'var(--color-page)' } : undefined} /></>}
      {kind === 'gap' && <path d="M0 6h9M19 6h9" strokeWidth="1.5" />}
      {kind === 'limit' && <><circle cx="14" cy="9" r="2" /><path d="M14 0v4" /></>}
      {kind === 'anomaly' && <><circle cx="14" cy="6" r="2" /><circle cx="14" cy="6" r="5" fill="none" /></>}
      {kind === 'clip' && <path d="M14 1l-4 8h8z" />}
      {kind === 'dot' && <circle cx="14" cy="6" r="3" stroke="none" />}
      {kind === 'hollow' && <circle cx="14" cy="6" r="3" fill="none" strokeWidth="1.5" />}
      {kind === 'tall' && <rect x="11.5" y="0" width="5" height="12" rx="2.5" stroke="none" />}
      {kind === 'small' && <circle cx="14" cy="6" r="2" fill="none" strokeWidth="1" />}
      {kind === 'bang' && <text x="14" y="11" textAnchor="middle" fontSize="14" fontWeight="700" stroke="none">!</text>}
      {kind === 'line' && <path d="M0 6h28" strokeWidth="2" />}
      {kind === 'dotted' && <path d="M0 6h28" strokeWidth="2" strokeDasharray="2 3" />}
    </svg>
  );
};

/** What the marks on a chart mean, for the (i) at its axis. */
export const ChartMarks: React.FC<{ set: keyof typeof SETS }> = ({ set }) => (
  <ul className="flex flex-col gap-1 text-sm text-ink-soft" aria-label={SETS[set].name}>
    {SETS[set].marks.map((m) => <li key={m.kind} className="flex items-center gap-2"><Mark kind={m.kind} />{m.label}</li>)}
  </ul>
);
