import React from 'react';
import type { VerdictIcon as Icon } from './tuneView';

const PATHS: Record<Icon, string> = {
  up: 'M12 21V4M4.500 11.500L12 4l7.500 7.500',
  down: 'M12 3v17M4.500 12.500L12 20l7.500-7.500',
  tick: 'M3 13l6 6L21 6',
  jagged: 'M2 13l4-7 4 12 4-12 4 12 4-7',
  crossed: 'M12 3a9 9 0 1 0 0 18 9 9 0 0 0 0-18zM5.600 5.600l12.800 12.800',
};

/** The shape beside the verdict word, so that the state does not rest on colour. */
const VerdictIcon: React.FC<{ icon: Icon; className?: string }> = ({ icon, className = '' }) => (
  <svg data-icon={icon} aria-hidden="true" viewBox="0 0 24 24" className={`shrink-0 ${className}`} fill="none" stroke="currentColor"
    strokeWidth={3} strokeLinecap="round" strokeLinejoin="round">
    <path d={PATHS[icon]} />
  </svg>
);

export default VerdictIcon;
