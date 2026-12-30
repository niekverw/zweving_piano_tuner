import React, { useEffect, useRef, useState } from 'react';
import { useLocation } from 'react-router';
import { useSessionStore } from '../../stores/session';
import { useAccount } from '../../stores/account';
import { Block, Loading } from '../../components/Block';
import PianoField from './PianoField';
import PianoRow from './PianoRow';
import HowItWorks, { ReadLinks, SignedOutIntro } from './HowItWorks';
import { HomeScreenTip } from '../../shared/guideText';
import { usePianoDialog } from '../../stores/pianoDialog';
import type { Session } from '../../types';

/** The Iowa Steinway of zweving.com, shown large to who has no pianos. The name too: elsewhere id 10 is someone's own. */
const EXAMPLE_PIANO = { id: 10, nameHas: 'Iowa' };

const PianosPage: React.FC = () => {
  const location = useLocation();
  const sessions = useSessionStore((s) => s.sessions);
  const status = useSessionStore((s) => s.sessionsStatus);
  const error = useSessionStore((s) => s.error);
  const loadSessions = useSessionStore((s) => s.loadSessions);
  const show = usePianoDialog((s) => s.show);
  // A deleted piano takes the button the dialog was opened from with it: the focus goes to "New piano".
  const newButton = useRef<HTMLButtonElement>(null);
  const deleted = (location.state as { deleted?: boolean } | null)?.deleted === true;

  // Pianos kept from before are listed at once; what is said about each waits for the list as it is now.
  // With none kept, what arrives is as it is now: no frame of placeholders in between.
  const [fresh, setFresh] = useState(() => sessions.length === 0);
  useEffect(() => { void loadSessions().then(() => setFresh(true)); }, [loadSessions]);
  useEffect(() => { document.title = 'Zweving: free online piano tuner'; }, []);

  // Who is asking decides what stands first: nothing is drawn before that is known.
  const username = useAccount((s) => s.username);
  const known = username !== undefined;
  const signedOut = username === null;
  const current = useSessionStore((s) => s.currentSession);
  const showCards = known && sessions.length > 0;
  // In the field, from your own pianos when you have any: the one opened last, else the example, else the one recorded on last.
  const own = sessions.filter((p) => p.mine);
  const pool = own.length > 0 ? own : sessions;
  const hero = pool.find((p) => p.id === current?.id)
    ?? pool.find((p) => p.id === EXAMPLE_PIANO.id && p.name.includes(EXAMPLE_PIANO.nameHas))
    ?? pool.reduce<Session | undefined>((best, p) => (!best || (p.last_activity_at ?? '') > (best.last_activity_at ?? '') ? p : best), undefined);
  const others = sessions.filter((p) => p !== hero);
  const hasOwn = own.length > 0;
  // Signed in, yours and the others are listed apart; signed out there is nothing of yours.
  const groups = (signedOut ? [{ title: 'Other pianos', pianos: others }] : [
    { title: 'Your pianos', pianos: others.filter((p) => p.mine) },
    { title: 'Pianos from others', pianos: others.filter((p) => !p.mine) },
  ]).filter((g) => g.pianos.length > 0);
  const askToSignIn = useAccount((s) => s.askToSignIn);
  const openForm = () => show({ kind: 'create' });
  const newPiano = () => { if (signedOut) askToSignIn('To add a piano, you need an account.', openForm); else openForm(); };
  const firstLoad = !known || ((status === 'loading' || status === 'idle') && sessions.length === 0);
  // The ready HTML of the home page, for who has no session cookie, has the intro in it: it stays while React starts.
  const prerendered = document.documentElement.hasAttribute('data-prerendered');
  const showIntro = prerendered ? !username : signedOut && !firstLoad;
  useEffect(() => { if (deleted && !firstLoad) newButton.current?.focus(); }, [deleted, firstLoad, location.key]);

  return (
    <main className="flex flex-col">
      <h1 className="sr-only">Pianos</h1>
      {showIntro && <SignedOutIntro tryBelow={firstLoad || showCards} />}
      {/* Names of pianos and their owners stay out of the text a search engine shows. */}
      <div data-nosnippet="" className="flex flex-col">
        {showCards && hero && <PianoField key={hero.id} piano={hero} fresh={fresh} />}
        {/* A box of its own: what takes its place is new, so no box that's on screen moves down. */}
        {firstLoad && <div className="px-(--size-gutter) pb-6"><Loading label="Loading pianos…" className="max-w-xl mt-6" /></div>}
        {!firstLoad && <div className="px-(--size-gutter) pb-6">
          {status === 'failed' && showCards && (
            <div role="status" className="card p-4 mt-4 flex flex-wrap items-center gap-3">
              <p className="flex-1 min-w-48 text-ink">The list couldn’t be refreshed and may be out of date.</p>
              <button type="button" className="btn" onClick={() => void loadSessions()}>Try again</button>
            </div>
          )}

          {known && status === 'failed' && !showCards && (
            <Block
              title="The pianos couldn’t be loaded"
              failed
              className="max-w-xl mt-6"
              actions={<button type="button" className="btn btn-primary" onClick={() => void loadSessions()}>Try again</button>}
            >
              Check your connection, then try again.
              {error && (
                <details className="mt-1 text-sm">
                  <summary className="py-3 cursor-pointer">Technical detail</summary>
                  <p className="break-words">{error}</p>
                </details>
              )}
            </Block>
          )}

          {known && status === 'ready' && !showCards && (
            <>
              <Block
                title="Add your first piano"
                className="max-w-xl my-6"
                actions={<button ref={newButton} type="button" className="btn btn-primary btn-lg" onClick={newPiano}>New piano</button>}
              >
                Your recordings, curves and progress are saved with it.
              </Block>
              {!signedOut && <HowItWorks />}
            </>
          )}

          {showCards && (
            <>
              {/* "New piano" stands on the line of the first heading. */}
              <div className="flex flex-wrap items-center gap-4 py-4">
                {groups[0] && <h2>{groups[0].title}</h2>}
                <button ref={newButton} type="button" className={`btn ${hasOwn ? '' : 'btn-primary'} ml-auto`} onClick={newPiano}>New piano</button>
              </div>
              {groups.map((g, i) => (
                <React.Fragment key={g.title}>
                  {i > 0 && <h2 className="pt-8 pb-4">{g.title}</h2>}
                  <ul aria-label={g.title}>{g.pianos.map((p) => <PianoRow key={p.id} piano={p} fresh={fresh} />)}</ul>
                </React.Fragment>
              ))}
              {/* For who has not started: with a piano of their own the pages say it. */}
              {!signedOut && (hasOwn ? <ReadLinks /> : <HowItWorks />)}
            </>
          )}
          {/* Only iPhones and iPads know this property. Last on the page, so it moves nothing. */}
          <div className="hidden pt-6 supports-[-webkit-touch-callout:none]:block"><HomeScreenTip /></div>
        </div>}
      </div>
    </main>
  );
};

export default PianosPage;
