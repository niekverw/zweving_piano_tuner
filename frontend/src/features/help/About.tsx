import React from 'react';
import LogoTile from '../../components/LogoTile';
import Part from '../../components/Part';
import { CURVE, GUIDE, REPOSITORY, RESEARCH, TECHNICAL } from '../../shared/documents';
import OutLink from '../../components/OutLink';

interface Item { name: string; text: React.ReactNode }

const STEPS: Item[] = [
  { name: '1. Record', text: 'Record the keys of your piano one by one. The app measures the pitch and stiffness of their strings.' },
  { name: '2. Analyze', text: 'Calculate tuning curves from your recordings and pick one. It says how high each note should be.' },
  { name: '3. Tune', text: 'Play a string. The meter shows how far off it is and which way to turn.' },
];

/** Why to use our own curve and not one of the others. The README has these points too. */
const CURVE_POINTS: Item[] = [
  { name: 'Made for your piano', text: 'It uses the stiffness of your own strings. Generic stretch is an average of other pianos.' },
  { name: '12 keys are enough', text: 'One smooth line through their stiffness fills in the rest. Record more for a more precise curve, especially around where the strings change: from copper to steel, or from one string to two or three.' },
  { name: 'Forgives a bad recording', text: 'One usually changes the line only a little.' },
  { name: 'Follows a jump in stiffness', text: 'For example, where the wound bass strings end. No other curve here looks for one.' },
  { name: 'Backed by published measurements', text: 'The highest notes are hard to measure, so there it also uses data from six other pianos (Young, 1952).' },
  { name: 'Different rules for bass and top', text: 'A study of three grands that looked well tuned found that too. 2:1 octaves uses one rule everywhere.' },
  { name: 'You choose the stretch', text: 'Try Wide on a grand with long bass strings, and Mild if they’re very stiff, as in a Yamaha CP70.' },
];

/** What each graph is good for. How to read it is in the (i) at the graph. */
const GRAPHS: Item[] = [
  { name: 'Pitch', text: <>The curve to tune to. Turn on <em>As recorded</em> to see how high each note was.</> },
  { name: 'In tune?', text: 'Which notes may need work, because their strings don’t match or because the note doesn’t fit its octaves, fifths and fourths. It can’t check every note.' },
  { name: 'Stiffness', text: 'How stiff the strings of each key are. A key far from the line may have a different kind of string, or was measured badly.' },
  { name: 'Overtones', text: 'How strong the partials (overtones) of each key are, and which keys sound different from nearby keys.' },
];

const LIMITS: Item[] = [
  { name: 'It can’t tell you when strings match.', text: 'Most notes have two or three strings that should sound the same. The app shows the beats between them and points out some that don’t match, but you have to hear when the beats are gone.' },
  { name: 'It doesn’t replace a piano tuner.', text: 'Turning pins takes practice, and strings can break. If your piano is valuable or far too low, call a professional.' },
  { name: 'The highest notes are often an estimate.', text: 'They have too few partials to measure well. The app marks them as estimated.' },
];

const Items: React.FC<{ of: Item[]; columns: string }> = ({ of, columns }) => (
  <ul className={`grid gap-x-(--size-gap) gap-y-3 ${columns}`}>
    {of.map(({ name, text }) => <li key={name}><b className="font-semibold">{name}</b><p>{text}</p></li>)}
  </ul>
);

/** What the app is, for who isn't a technician. The facts are those of the README and of backend/app/access.py. */
const About: React.FC = () => (
  <div className="flex flex-col gap-6 pb-2">
    <div className="flex items-start gap-4">
      <LogoTile size={56} />
      <div className="flex max-w-2xl flex-col gap-2">
        <p className="text-lg [&_a]:text-lg">
          Zweving helps you tune a piano and get to know it, in your browser. It’s also a research project: its methods are based on{' '}
          <OutLink href={RESEARCH.path}>piano tuning research</OutLink>. The{' '}
          <OutLink href={CURVE.path}>Zweving curve</OutLink> that it recommends is our own.
        </p>
        <p>The name is Dutch for the beating you hear between two strings that are slightly out of tune.</p>
        <p>Read more: <OutLink href={GUIDE.path}>{GUIDE.name}</OutLink> and the <OutLink href={TECHNICAL.path}>technical review</OutLink>.</p>
      </div>
    </div>

    <Part title="How it works"><Items of={STEPS} columns="md:grid-cols-3" /></Part>

    <Part title="Why we recommend the Zweving curve">
      <p className="mb-3 max-w-2xl">
        Piano strings are stiff, so octaves sound best a little wider than exactly double. How much wider depends on your piano.{' '}
        <OutLink href={CURVE.path}>How the Zweving curve works</OutLink>
      </p>
      <ul className="flex max-w-2xl list-disc flex-col gap-2 pl-5">
        {CURVE_POINTS.map(({ name, text }) => <li key={name}><b className="font-semibold">{name}.</b> {text}</li>)}
      </ul>
    </Part>

    <Part title="The graphs on Analyze"><Items of={GRAPHS} columns="md:grid-cols-2" /></Part>

    <Part title="What it can’t do"><Items of={LIMITS} columns="md:grid-cols-3" /></Part>

    <div className="grid gap-x-(--size-gap) gap-y-6 md:grid-cols-2">
      <Part title="Your recordings">
        <p>Everyone can hear the recordings of every public piano, and see and download the measurements.</p>
        <p>Only you can see and hear your private pianos. But the recordings aren’t encrypted, so whoever runs the site can still get to them.</p>
        <p>You can try everything on somebody else’s piano, but nothing is saved. To save your own piano, you need an account.</p>
      </Part>
      <Part title="Who made it">
        <p>Made by Niek Verweij. It’s free and open source, under the GPL-3.0-or-later license.</p>
        <p><OutLink href={REPOSITORY}>Source code and questions on GitHub</OutLink></p>
        <p>If you use the research or the code, please <OutLink href={`${CURVE.path}#cite`}>cite it</OutLink>. A star on GitHub helps others find it.</p>
      </Part>
    </div>

    <Part title="Thanks to">
      <ul className="grid list-disc gap-x-(--size-gap) gap-y-1 pl-5 md:grid-cols-2">
        <li className="md:mr-5">Haye Hinrichsen and Christoph Wick, for the Entropy Piano Tuner. One of the methods is a port of it.</li>
        <li>Beici Liang, for code that measures how stiff the strings are.</li>
        <li className="md:mr-5">The University of Iowa Electronic Music Studios, for the Steinway recordings, played by Evan Mazunik.</li>
        <li>
          Rudi Fiasco, for the <OutLink href="https://archive.org/details/K18UprightPiano">recordings of a Kawai K18 upright</OutLink>,{' '}
          <OutLink href="https://creativecommons.org/licenses/by/4.0/">CC BY 4.0</OutLink>. We kept one recording per key, cut it
          to 4 seconds and stored it as FLAC.
        </li>
        <li className="md:mr-5">
          Masataka Goto and colleagues, for the piano recordings of the{' '}
          <OutLink href="https://zenodo.org/records/17170844">RWC Music Database</OutLink> (Goto et al. 2003),{' '}
          <OutLink href="https://creativecommons.org/licenses/by-nc/4.0/">CC BY-NC 4.0</OutLink>. We cut them into single notes
          of at most 4 seconds and stored them as FLAC.
        </li>
        <li className="md:mr-5">
          Valentin Emiya and colleagues, for the upright piano recordings of{' '}
          <OutLink href="https://zenodo.org/records/18160555">MAPS</OutLink>,{' '}
          <OutLink href="https://creativecommons.org/licenses/by-nc-sa/2.0/fr/">CC BY-NC-SA 2.0 France</OutLink>. We chose one
          recording per key and stored them as FLAC, under the same license.
        </li>
        <li>The Braille Institute, for the typeface Atkinson Hyperlegible Next.</li>
      </ul>
    </Part>
  </div>
);

export default About;
