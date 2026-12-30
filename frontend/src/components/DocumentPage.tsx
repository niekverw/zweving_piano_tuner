import React from 'react';
import Part from './Part';
import Wordmark from './Wordmark';
import { DOCUMENTS } from '../shared/documents';

export interface DocumentPart { id: string; title: string; body: React.ReactNode }

/**
 * A page to read, outside the app: the guide and the research. Made at build time without the app's script
 * (src/prerender.tsx): no state, no stores, and only ordinary links.
 */
const DocumentPage: React.FC<{ path: string; title: string; intro: React.ReactNode; parts: DocumentPart[] }> = ({ path, title, intro, parts }) => (
  <>
    <header className="flex min-h-14 items-center justify-between gap-3 px-(--size-gutter)">
      <a href="/" title="All pianos" className="flex h-10 -mx-2 items-center rounded-control px-2 hover:bg-wash"><Wordmark /></a>
      <a href="/" className="btn">Open the app</a>
    </header>
    <main className="mx-auto grid max-w-[1120px] content-start gap-x-16 px-(--size-gutter) pt-3 pb-12 safe-bottom lg:grid-cols-[220px_minmax(0,760px)]">
      <div className="flex flex-col gap-2 pb-6 lg:col-start-2">
        {/* Above the title, so that it stands in the same place on every page, however long the title is. */}
        <nav aria-label="Pages to read" className="mb-3 flex flex-wrap gap-x-5 border-b text-sm font-medium sm:gap-x-7">
          {DOCUMENTS.map((d) => (d.path === path
            ? <span key={d.path} aria-current="page" className="flex min-h-target items-center border-y-3 border-t-transparent border-b-ink">{d.name}</span>
            : <a key={d.path} href={d.path} className="flex min-h-target items-center underline-offset-4 hover:underline">{d.name}</a>))}
        </nav>
        <h1 className="text-2xl text-balance">{title}</h1>
        {intro}
      </div>
      <nav aria-label="On this page" className="hidden self-start border-t pt-4 lg:col-start-1 lg:row-start-2 lg:flex lg:flex-col lg:gap-2 lg:sticky lg:top-4 text-sm">
        <b className="font-semibold">On this page</b>
        {parts.map((p) => <a key={p.id} href={`#${p.id}`} className="text-ink-soft hover:underline">{p.title}</a>)}
      </nav>
      <div className="flex min-w-0 flex-col gap-7 lg:col-start-2">
        {parts.map((p) => <Part key={p.id} id={p.id} level={2} title={p.title}>{p.body}</Part>)}
      </div>
    </main>
  </>
);

export default DocumentPage;
