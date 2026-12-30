import React from 'react';
import Part from '../../../components/Part';
import { CarefulList, CheckByEar, OneNote, OrderText, SCREEN_TIP, TITLES } from '../../../shared/guideText';
import OutLink from '../../../components/OutLink';
import { GUIDE } from '../../../shared/documents';
import VerdictIcon from '../VerdictIcon';
import { INSTRUMENTS } from '../../../stores/settings';
import { IN_TUNE_ENTER_CENTS } from '../tuneState';
import { INSTRUMENT_TEXTS } from './instrumentTexts';
import InstrumentExample from './InstrumentExample';

const WORDS: { word: string; text: string }[] = [
  { word: 'RAISE, LOWER', text: 'The pitch has to go up or down. The arrow at the pin shows which way to turn.' },
  { word: 'IN TUNE', text: `The string is within ${IN_TUNE_ENTER_CENTS} ¢ of the target.` },
  { word: 'PITCH OK', text: 'Two strings sound together and the pitch is right. Now listen for beats.' },
  { word: 'UNSTEADY', text: 'The pitch is still moving. Stop turning and let the note ring.' },
  { word: 'Not confirmed', text: 'The app isn’t sure what it hears. Other strings may be ringing, or the pitch may be far off. Mute the other strings and play again.' },
];

/** For while you're at the piano: a tab of the Help window. What to read up on beforehand is on the guide page. */
const HowToTune: React.FC = () => (
  <div className="flex flex-col gap-6 pb-2">
    <p className="text-sm text-ink-soft">New to tuning? Read <OutLink href={GUIDE.path}>{GUIDE.name}</OutLink> first.</p>

    <Part title={TITLES.order}>
      <OrderText />
    </Part>

    <Part title={TITLES.note}>
      <OneNote heading="h4" />
    </Part>

    <Part title="Reading the pointer">
      <p>The number says how far the string is from its target, in cents (¢): hundredths of a semitone. Left of the middle means that the string is too low, and right that it’s too high.</p>
      <p>The strobe turns left when the string is too low and right when it’s too high. It stands still when the string is in tune or the app isn’t sure.</p>
      <dl className="grid gap-x-(--size-gap) gap-y-2 md:grid-cols-[11rem_minmax(0,1fr)]">
        {WORDS.map(({ word, text }) => <React.Fragment key={word}><dt className="font-bold">{word}</dt><dd>{text}</dd></React.Fragment>)}
      </dl>
    </Part>

    <Part title="The five instruments">
      <p>{SCREEN_TIP}</p>
      {INSTRUMENTS.map((id) => {
        const { name, about, good, notGood } = INSTRUMENT_TEXTS[id];
        return (
          <section key={id} aria-label={name} className="grid gap-x-(--size-gap) gap-y-2 py-2 md:grid-cols-[15rem_minmax(0,1fr)_minmax(0,1fr)]">
            <div><h4 className="font-semibold">{name}</h4><p className="text-sm">{about}</p></div>
            {([['Good', 'tick', good], ['Not good', 'crossed', notGood]] as const).map(([word, icon, text]) => (
              <figure key={word} className="flex min-w-0 flex-col gap-1">
                <InstrumentExample instrument={id} good={word === 'Good'} />
                <figcaption className="text-sm"><b className="inline-flex items-center gap-1"><VerdictIcon icon={icon} className="size-4" />{word}.</b> {text}</figcaption>
              </figure>
            ))}
          </section>
        );
      })}
    </Part>

    <Part title={TITLES.ear}>
      <CheckByEar />
    </Part>

    <Part title={TITLES.careful}>
      <CarefulList>
        <li>Is the whole piano more than about 25 cents too low, or are the strings old or rusty? Ask a piano tuner. Raising it can break strings, and it takes more than one round.</li>
      </CarefulList>
    </Part>
  </div>
);

export default HowToTune;
