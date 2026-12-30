import React from 'react';

/**
 * The app's own line icons: round ends, drawn on a 16 px grid.
 * They take their colour from the surrounding text (currentColor), so tokens decide the colour.
 */
interface IconProps { size?: number; className?: string }

const Svg: React.FC<IconProps & { children: React.ReactNode }> = ({ size = 16, className, children }) => (
  <svg
    width={size} height={size} viewBox="0 0 16 16" fill="none" stroke="currentColor"
    strokeWidth="1.75" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true" focusable="false" className={className}
  >
    {children}
  </svg>
);

export const IconMic: React.FC<IconProps> = (p) => (
  <Svg {...p}><rect x="6" y="1.75" width="4" height="7" /><path d="M3.5 7.5v1a4.5 4.5 0 0 0 9 0v-1M8 13v1.5M5.5 14.5h5" /></Svg>
);
export const IconAccount: React.FC<IconProps> = (p) => (
  <Svg {...p}><circle cx="8" cy="5" r="2.75" /><path d="M2.75 14a5.25 5.25 0 0 1 10.5 0" /></Svg>
);
export const IconSettings: React.FC<IconProps> = (p) => (
  <Svg {...p}><path d="M2 4.5h12M2 8h12M2 11.5h12" /><path d="M5.5 3v3M10.5 6.5v3M7 10v3" /></Svg>
);
/** Points right; rotate it a quarter turn for "open". */
export const IconChevron: React.FC<IconProps> = (p) => (
  <Svg {...p}><path d="M6 3.5 10.5 8 6 12.5" /></Svg>
);
export const IconPlay: React.FC<IconProps> = (p) => (
  <Svg {...p}><path d="M4.5 3v10L12.5 8Z" /></Svg>
);
export const IconStop: React.FC<IconProps> = (p) => (
  <Svg {...p}><rect x="4" y="4" width="8" height="8" /></Svg>
);
export const IconTick: React.FC<IconProps> = (p) => (
  <Svg {...p}><path d="M3 8.5 6.5 12 13 4.5" /></Svg>
);
/** An arrow round to where it began: all from the start again. */
export const IconStartOver: React.FC<IconProps> = (p) => (
  <Svg {...p}><path d="M3.2 5.2A5.5 5.5 0 1 1 2.5 8" /><path d="M2.75 2v3.5h3.5" /></Svg>
);
/** A crossed circle: do not act on this, or this went wrong. */
export const IconNotAllowed: React.FC<IconProps> = (p) => (
  <Svg {...p}><circle cx="8" cy="8" r="6" /><path d="m3.8 3.8 8.4 8.4" /></Svg>
);
/** A circle half filled: light and dark. */
export const IconAppearance: React.FC<IconProps> = (p) => (
  <Svg {...p}><circle cx="8" cy="8" r="6" /><path d="M8 2a6 6 0 0 1 0 12Z" fill="currentColor" /></Svg>
);
/** A question mark in a circle: help. */
export const IconHelp: React.FC<IconProps> = (p) => (
  <Svg {...p}><circle cx="8" cy="8" r="6.25" strokeWidth="1.5" /><path d="M6.2 6.4a1.8 1.8 0 1 1 2.7 1.55C8.3 8.3 8 8.6 8 9.1" strokeWidth="1.5" /><circle cx="8" cy="11.2" r=".9" fill="currentColor" stroke="none" /></Svg>
);
/** Three dots: a list of actions. */
export const IconMore: React.FC<IconProps> = (p) => (
  <Svg {...p}><g fill="currentColor" stroke="none"><circle cx="3.2" cy="8" r="1.4" /><circle cx="8" cy="8" r="1.4" /><circle cx="12.8" cy="8" r="1.4" /></g></Svg>
);
