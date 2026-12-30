import React from 'react';
import { IconTick } from '../assets/icons';

interface TickProps extends Omit<React.ComponentProps<'button'>, 'type' | 'aria-pressed'> {
  on: boolean;
}

/** A box with a name after it: one thing, on or off. */
const Tick: React.FC<TickProps> = ({ on, className = '', children, ...button }) => (
  <button type="button" className={`chip ${className}`} aria-pressed={on} {...button}>
    <span aria-hidden="true" className="ck">{on && <IconTick size={14} />}</span>
    {children}
  </button>
);

export default Tick;
