import React from 'react';
import DocumentPage, { type DocumentPart } from '../../components/DocumentPage';
import { GUIDE } from '../../shared/documents';
import { CarefulList, CheckByEar, HomeScreenTip, OneNote, OrderText, SCREEN_TIP, TITLES } from '../../shared/guideText';

const LINKS = {
  often: 'https://www.ptg.org/teacher-resources/caring-for-a-piano/how-often',
  beginners: 'https://my.ptg.org/ptgeducation/beginner/faqs',
  pitchRaise: 'https://kawaius.com/faq/what-is-pitch-raising',
};

const PARTS: DocumentPart[] = [
  { id: 'yourself', title: 'Should you do it yourself?', body: (
    <>
      <p>You can, if the piano is only a little out of tune and you have patience. Don’t start with the whole piano. Find one note in the middle that sounds sour on its own: its two or three strings no longer match. Tune those to each other first, and do a few more before you go on.</p>
      <p>Call a piano tuner instead when:</p>
      <ul className="list-disc pl-5">
        <li>the piano hasn’t been tuned for years, or is far too low in pitch. It may need more than one round of tuning before it stays at pitch.</li>
        <li>strings are rusty or broken, or pins turn too easily and don’t hold.</li>
        <li>keys stick or notes don’t sound. That’s repair, not tuning.</li>
        <li>it’s valuable, or you’d be upset if a string broke.</li>
      </ul>
    </>
  ) },
  { id: 'need', title: 'What you need', body: (
    <>
      <ul className="list-disc pl-5">
        <li>A tuning lever that fits the pins, and a few rubber mutes.</li>
        <li>A quiet room, with the microphone near the strings.</li>
        <li>{SCREEN_TIP}</li>
        <li>A tuning curve, which says how high each note should be. Record your piano to get its own curve, or use the generic one.</li>
      </ul>
      <HomeScreenTip />
      <p><b>The lever.</b> It’s also called a tuning hammer. A size 2 star tip fits most pianos; a very old one may need another size. Don’t use pliers or an ordinary wrench: they can damage the piano.</p>
      <p><b>The mutes.</b> Rubber wedges go between the strings and silence the ones you aren’t tuning. On an upright the hammers are in the way, so a Papps mute, a long spring clip, is easier there.</p>
      <p><b>Recording.</b> Your piano doesn’t have to be in tune when you record it: the recommended curve, the Zweving curve, is based on how stiff the strings are, and tuning hardly changes that. The exception is a piano that’s far too low, by about half a semitone (half the step to the next key) or more. A piano tuner has to tune it roughly first. Then record it again and fine-tune.</p>
    </>
  ) },
  { id: 'time', title: 'How long it takes', body: (
    <p>An experienced tuner needs one to two hours. Your first whole piano can take from four hours to a few days. There are about 230 strings and it’s tiring work, so spread it out.</p>
  ) },
  { id: 'when', title: 'When to tune', body: (
    <p>Most pianos need tuning about twice a year. The pitch goes up when the air gets humid and down when it gets dry, over a few weeks. Tune at about the same time each year.</p>
  ) },
  { id: 'strings', title: 'Getting to the strings', body: (
    <>
      <p>On an upright, open the lid and look inside at both ends of the front panel. It’s usually held by a clip or a hook, without screws. Lift it out and put it somewhere safe. On a grand, open the lid and slide out the music desk.</p>
      <p>Then find the pins of one note. Most notes have three strings. Bass notes have two, and the lowest ones only have one.</p>
    </>
  ) },
  { id: 'order', title: TITLES.order, body: <OrderText /> },
  { id: 'note', title: TITLES.note, body: (
    <>
      <p>These steps use Zweving’s meter. Other tuning apps work much the same.</p>
      <p>Beats are the slow wave you hear when two strings are almost the same: wow, wow, wow. The closer they get, the slower it goes. Strings of one note that match are called a unison.</p>
      <OneNote heading="h3" />
    </>
  ) },
  { id: 'ear', title: TITLES.ear, body: <CheckByEar /> },
  { id: 'careful', title: TITLES.careful, body: (
    <>
      <CarefulList />
      <p>If a string does break, leave it and call a piano tuner for a new one.</p>
    </>
  ) },
  { id: 'zweving', title: 'Tuning with Zweving', body: (
    <>
      <p>Zweving is a free, open-source app (GPL-3.0-or-later) that runs in your browser, on a computer or a phone. You record 12 or more keys. The app calculates a tuning curve for your whole piano, and then takes you from string to string.</p>
      <img src="/tune.png" alt="The Tune page: A4 is 4 cents too high and the app says to lower it" loading="lazy" className="w-full rounded-control border" />
      <p className="flex flex-col gap-x-4 gap-y-2 py-2 sm:flex-row sm:items-center">
        <a href="/" className="btn btn-primary btn-lg shrink-0">Open Zweving</a>
        <span>You can try it on a piano that’s already there, without an account.</span>
      </p>
    </>
  ) },
  { id: 'more', title: 'Read more', body: (
    <p>From the Piano Technicians Guild: <a href={LINKS.often} className="text-link text-base!">how often to tune</a> and <a href={LINKS.beginners} className="text-link text-base!">questions from beginners</a>. From Kawai: <a href={LINKS.pitchRaise} className="text-link text-base!">what a pitch raise is</a>.</p>
  ) },
];

/** The page /how-to-tune-a-piano. */
const GuidePage: React.FC = () => (
  <DocumentPage
    path={GUIDE.path}
    title="How to tune a piano yourself"
    intro={<p className="text-lg">A tuning app shows how far off a string is. Your hands turn the pin that holds the string, and your ears decide when the strings of a note match.</p>}
    parts={PARTS}
  />
);

export default GuidePage;
