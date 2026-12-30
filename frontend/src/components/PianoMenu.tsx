import React from 'react';
import Menu from './Menu';
import { pianoItems, type PianoCounts } from '../shared/pianoItems';
import type { Session } from '../types';

type Props = Omit<React.ComponentProps<typeof Menu>, 'label' | 'items'> & { piano: Session; counts: PianoCounts };

/** The actions on a piano, behind its name in the header and behind "..." on Pianos. A phone lists them in its "..." sheet (PhoneBar). */
const PianoMenu: React.FC<Props> = ({ piano, counts, ...menu }) => <Menu label={`Actions for ${piano.name}`} items={pianoItems(piano, counts)} {...menu} />;

export default PianoMenu;
