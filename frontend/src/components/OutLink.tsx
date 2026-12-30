import React from 'react';

/** A link from the app to another site or to a page to read: a new tab, so that the app stays as it is. A long one wraps. */
const OutLink: React.FC<{ href: string; children: React.ReactNode }> = ({ href, children }) => (
  <a href={href} target="_blank" rel="noopener" className="text-link inline-block whitespace-normal!">{children}<span className="sr-only"> (opens in a new tab)</span></a>
);

export default OutLink;
