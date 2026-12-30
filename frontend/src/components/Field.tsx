import React from 'react';

/**
 * What the field says to do: act on it (turn, play, choose), it is good (in tune, recording passed), or wait (do not
 * act on this reading). Colour and frame follow the state; the caller adds the word and the icon, so that the state
 * is never told by colour alone.
 */
export type FieldState = 'act' | 'good' | 'wait';

/** The one full-width coloured area of a page: the thing in hand. */
const Field: React.FC<React.ComponentPropsWithoutRef<'section'> & { state: FieldState }> = ({ state, className = '', ...rest }) => (
  <section {...rest} data-state={state} className={`field ${className}`} />
);

export default Field;
