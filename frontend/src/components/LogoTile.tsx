import React from 'react';
import tile from '../assets/logo-tile.svg';

/**
 * The logo as its icon, for where an open piano needs the way back. The Z of `public/icon.svg`, cropped closer so that its
 * edges fall on whole pixels at 24 px. Its colors are the app icon's, the same in both themes. Decorative: the link around
 * it is named.
 */
const LogoTile: React.FC<{ size: number }> = ({ size }) => (
  <img src={tile} width={size} height={size} alt="" aria-hidden="true" className="shrink-0" />
);

export default LogoTile;
