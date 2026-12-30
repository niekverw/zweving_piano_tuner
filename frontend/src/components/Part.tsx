import React from 'react';

/** One part of a text to read: a line above it and its heading. `level` 2 is for a page of its own, with `id` for links to it. */
const Part: React.FC<{ title: string; level?: 2 | 3; id?: string; children: React.ReactNode }> = ({ title, level = 3, id, children }) => (
  <section id={id} aria-label={title} className="flex flex-col gap-2 border-t pt-4">
    {level === 2 ? <h2>{title}</h2> : <h3 className="text-lg">{title}</h3>}
    {children}
  </section>
);

export default Part;
