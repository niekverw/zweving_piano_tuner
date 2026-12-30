import React from 'react';
import OutLink from '../../components/OutLink';
import { GUIDE, RESEARCH } from '../../shared/documents';

/** The four steps, one plain sentence each. The only place this wording lives. */
const HOW_IT_WORKS: readonly { name: string; text: string; read?: typeof GUIDE }[] = [
  { name: 'New piano', text: 'Add the piano you want to tune.' },
  { name: 'Record', text: 'Play the 12 keys that the app marks. More keys give a more precise result, especially where copper strings change to steel.' },
  { name: 'Analyze', text: 'Pick a curve. It says how high to tune.', read: RESEARCH },
  { name: 'Tune', text: 'Choose a note and follow the meter.', read: GUIDE },
];

/** The four steps, for who is not signed in or has no piano yet. */
const HowItWorks: React.FC = () => (
  <div className="@container border-t">
  <ol aria-label="How it works" className="piano-steps py-4">
    {HOW_IT_WORKS.map((s, i) => (
      <li key={s.name} className="flex flex-col items-start">
        <b className="font-semibold">{i + 1}. {s.name}</b>
        <p className="text-sm text-ink-soft">{s.text}</p>
        {s.read && <OutLink href={s.read.path}>{s.read.name}</OutLink>}
      </li>
    ))}
  </ol>
  </div>
);

/** The same pages to read, at the foot of the list, for who has a piano and doesn't see the steps. */
export const ReadLinks: React.FC = () => (
  <p className="flex flex-wrap gap-x-6 gap-y-7 border-t pt-6">
    {[GUIDE, RESEARCH].map((d) => <OutLink key={d.path} href={d.path}>{d.name}</OutLink>)}
  </p>
);

/**
 * What stands above the pianos for who is not signed in. No stores: the home page's ready HTML is made of it too
 * (src/prerender.tsx).
 */
export const SignedOutIntro: React.FC<{ tryBelow: boolean }> = ({ tryBelow }) => (
  <div className="px-(--size-gutter)">
    {/* The last sentence keeps its room when there's nothing to try, so that the text and the steps stay where they are. */}
    <p className="pt-2 pb-3 text-lg">Record your piano, compare tuning curves, and tune with a live meter. Create an account to save your own piano. <b className={tryBelow ? undefined : 'invisible'}>Try it on a piano below.</b></p>
    <HowItWorks />
  </div>
);

export default HowItWorks;
