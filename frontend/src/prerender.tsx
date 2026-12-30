/**
 * Ready HTML for the pages search engines may list, written into dist/ after `vite build` (the script `build`):
 * - home.html: the app, with the text a visitor who is not signed in reads first already in #root. nginx gives it
 *   out for "/" when there is no session cookie; React draws over it.
 * - how-to-tune-a-piano.html, piano-tuning-research.html, piano-tuning-research-technical.html and zweving-curve.html:
 *   documents without the app.
 * - data/: the numbers of the technical review and of the page about the Zweving curve, to download.
 */
import { copyFileSync, mkdirSync, readdirSync, readFileSync, writeFileSync } from 'node:fs';
import type { ReactElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import Wordmark from './components/Wordmark';
import GuidePage from './features/guide/GuidePage';
import { SignedOutIntro } from './features/pianos/HowItWorks';
import CurvePage from './features/research/curve/CurvePage';
import ResearchPage from './features/research/ResearchPage';
import TechnicalPage from './features/research/technical/TechnicalPage';

/** The site's name in search results. */
const SITE = { '@context': 'https://schema.org', '@type': 'WebSite', name: 'Zweving', url: 'https://zweving.com/' };

/** Replace what has to be there: a change of index.html must not leave a page silently half made. */
function replace(html: string, what: RegExp, by: string): string {
  if (!what.test(html)) throw new Error(`prerender: ${what} is not in dist/index.html`);
  return html.replace(what, () => by);
}

function page(name: string, html: string): void {
  if (!html.includes('<h1')) throw new Error(`prerender: ${name} has no h1`);
  writeFileSync(`dist/${name}`, html);
}

const app = readFileSync('dist/index.html', 'utf8');

// The header holds the name alone, where the app's header has it, so that nothing moves when React takes over.
const home = renderToStaticMarkup(
  <div className="shell min-h-dvh flex flex-col">
    <header className="flex min-h-14 items-center px-(--size-gutter)"><Wordmark /></header>
    <main className="flex flex-col">
      <h1 className="sr-only">Pianos</h1>
      <SignedOutIntro tryBelow />
    </main>
  </div>,
);
let out = replace(app, /<html /, '<html data-prerendered ');
out = replace(out, /<\/head>/, `<script type="application/ld+json">${JSON.stringify(SITE)}</script>\n  </head>`);
page('home.html', replace(out, /<div id="root"><\/div>/, `<div id="root">${home}</div>`));

/** A document with the app's styles and theme script, but without the app. */
function document(name: string, title: string, description: string, body: ReactElement): void {
  let html = replace(app, /<script type="module"[^>]*><\/script>/, '');
  html = html.replace(/<link rel="modulepreload"[^>]*>/g, '');
  html = replace(html, /<title>[^<]*<\/title>/, `<title>${title}</title>`);
  for (const [key, value] of [
    ['name="description"', description], ['property="og:title"', title], ['property="og:description"', description],
    ['name="twitter:title"', title], ['name="twitter:description"', description],
  ]) html = replace(html, new RegExp(`<meta ${key} content="[^"]*"`), `<meta ${key} content="${value}"`);
  page(name, replace(html, /<div id="root"><\/div>/, `<div id="root">${renderToStaticMarkup(body)}</div>`));
}
document('how-to-tune-a-piano.html', 'How to tune a piano yourself, step by step | Zweving',
  'What you need, how long it takes, which string to tune first, how not to break one, and when to call a piano tuner instead.', <GuidePage />);
document('piano-tuning-research.html', 'Piano tuning research: what’s known and what isn’t | Zweving',
  'Why octaves are stretched, how a tuning curve is made, what listeners prefer and what nobody has settled yet. A review of the studies, with sources.', <ResearchPage />);
document('piano-tuning-research-technical.html', 'Technical review: piano inharmonicity, stretch and tuning methods | Zweving',
  'The numbers behind piano tuning research: string stiffness, Railsback’s stretch key by key, methods for calculating a tuning, listening tests, data to download.', <TechnicalPage />);
document('zweving-curve.html', 'How the Zweving curve works: a piano tuning curve from string stiffness | Zweving',
  'How Zweving calculates a tuning curve for your piano from how stiff its strings are: the idea, the steps, the formulas, the settings and the code.', <CurvePage />);

const DATA = '../docs/literature/data';
mkdirSync('dist/data', { recursive: true });
for (const file of readdirSync(DATA).filter((name) => name.endsWith('.csv'))) copyFileSync(`${DATA}/${file}`, `dist/data/${file}`);

// One picture for the README and the guide.
copyFileSync('../docs/images/tune.png', 'dist/tune.png');
