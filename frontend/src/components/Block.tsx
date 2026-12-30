import React, { useId } from 'react';
import { IconNotAllowed } from '../assets/icons';

interface BlockProps {
  title: string;
  /** Something went wrong: a thick edge and an icon. Otherwise it is an empty state. */
  failed?: boolean;
  /** The page's own title (h1) or a part of it (h2). */
  heading?: 'h1' | 'h2' | 'p';
  children?: React.ReactNode;
  /** One main button, and at most a quieter one. */
  actions?: React.ReactNode;
  className?: string;
}

/** An empty or failed state: what it is, what to do, and the button that does it. */
export const Block: React.FC<BlockProps> = ({ title, failed = false, heading: Heading = 'h2', children, actions, className = '' }) => {
  const titleId = useId();
  return (
    <section
      aria-labelledby={titleId}
      className={`card flex flex-col items-start gap-3 px-5 py-4 ${failed ? 'border-ink! border-(length:--stroke-frame)!' : ''} ${className}`}
    >
      <Heading id={titleId} className="flex items-center gap-2 text-lg font-bold">
        {failed && <IconNotAllowed size={20} className="shrink-0" />}
        {title}
      </Heading>
      {children && <div className="text-ink-soft">{children}</div>}
      {actions && <div className="flex flex-wrap gap-2">{actions}</div>}
    </section>
  );
};

/** Loading: dashed outlines where the content will be, and words that say what is coming. */
export const Loading: React.FC<{ label: string; className?: string }> = ({ label, className = '' }) => (
  <div role="status" aria-busy="true" className={`flex flex-col gap-3 ${className}`}>
    <span className="skeleton max-w-64" aria-hidden="true" />
    <span className="skeleton" aria-hidden="true" />
    <p className="text-ink-soft">{label}</p>
  </div>
);
