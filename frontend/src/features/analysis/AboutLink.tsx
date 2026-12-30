import React from 'react';
import { aboutKey, methodName } from '../../methods';
import { useAboutTarget } from './aboutTarget';

/** The one way to a method's explanation: jumps to its block in "About the methods" and opens it. */
export const AboutLink: React.FC<{ id: string; name?: string; className?: string }> = ({ id, name, className = '' }) => {
  const show = useAboutTarget((s) => s.show);
  return (
    <a
      href={`#about-${aboutKey(id)}`}
      aria-label={`About ${name ?? methodName(id)}`}
      onClick={(e) => { e.preventDefault(); show(id); }}
      className={`inline-flex items-center min-h-11 -my-3 px-1 text-sm text-ink-soft underline underline-offset-4 decoration-line hover:text-ink ${className}`}
    >
      About
    </a>
  );
};
