import React from 'react';
import DocumentPage, { type DocumentPart } from '../../components/DocumentPage';
import { CURVE, REPOSITORY, RESEARCH } from '../../shared/documents';
import PartialsDrawing from './PartialsDrawing';
import { PRACTICE, SOURCES, type PracticeId, type Source, type SourceId } from './sources';

const LINK = 'underline underline-offset-4';

/** A short reference in the text, which jumps to the full one at the end. */
const Ref: React.FC<{ to: SourceId | PracticeId; children: React.ReactNode }> = ({ to, children }) => (
  <a href={`#source-${to}`} className={LINK}>{children}</a>
);

/** What the app does with the part above it. */
const InApp: React.FC<{ children: React.ReactNode }> = ({ children }) => (
  <p className="mt-2 border-l-4 border-ink pl-4"><b className="font-semibold">In this app:</b> {children}</p>
);

const SourceList: React.FC<{ of: Record<string, Source> }> = ({ of }) => (
  <ul className="flex flex-col gap-3">
    {Object.entries(of).map(([id, { who, year, title, where, href, read }]) => (
      <li key={id} id={`source-${id}`} className="scroll-mt-4 rounded-control wrap-anywhere target:bg-wash">
        {who} ({year}). <a href={href} className={LINK}>{title}</a>. {where}.{read && <span className="text-ink-soft"> {read}</span>}
      </li>
    ))}
  </ul>
);

const PARTS: DocumentPart[] = [
  { id: 'stretch', title: 'Why are octaves stretched?', body: (
    <>
      <p>A piano string makes many tones at once. They’re called partials (overtones), and the 1st partial is the note itself. In an ideal string the 2nd partial would be exactly twice as high, the 3rd three times as high, and so on. But real strings are stiff. That pushes all partials up, and the high ones the most.</p>
      <p>Take middle C, called C4, and C5, the C an octave above it. C5’s 1st partial should have the same pitch as C4’s 2nd partial, and C5’s 2nd partial the same pitch as C4’s 4th. When two partials line up like that, they sound smooth together. When they’re slightly apart, you hear beats, a slow wobble. Stiffness pushes C4’s partials up, so C5 has to go up a little too.</p>
      <PartialsDrawing />
      <p>No single octave width makes every pair line up, so tuners choose which partials to line up. They make octaves a little wider than exactly double. That’s called stretch.</p>
      <p><Ref to="railsback">Railsback (1938)</Ref> measured a number of pianos right after they were tuned. The octaves were stretched, most of all at both ends of the keyboard. A <Ref to="railsbackStudy">second short summary</Ref> from that year counts 16 grand pianos and 12 uprights, and the uprights were stretched even more.</p>
      <p><Ref to="schuck">Schuck and Young (1943)</Ref> printed Railsback’s average as a graph. They also measured strings, and calculated a simple tuning for one grand. It had the same shape as Railsback’s average, with less stretch. They called stretch a natural result of stiffness.</p>
      <p>Is stiffness the whole story? <Ref to="jaatinen2022">Jaatinen and Pätynen (2022)</Ref> had 15 piano tuners tune a keyboard with computer-made tones, over headphones. With the partials of stiff strings, the result looked much like Railsback’s, though the lowest bass notes weren’t tuned as far down. With the exact partials of ideal strings, there was almost no stretch.</p>
      <p>But when tuners and musicians heard the two notes of an octave one after the other, they made it wider than exactly double, even with exact partials. <Ref to="jaatinen2019">Another study</Ref> found the same with 36 musicians and the sounds of orchestra instruments. Jaatinen and Pätynen conclude that stiffness is the main reason for the stretch. Hearing seems to add some.</p>
      <InApp>you can tune without recording your piano first. The app then uses Railsback’s average of 16 grand pianos, called Generic stretch. We read it from the graph in Schuck and Young and added the top key, which isn’t in it. For high notes our numbers are lower than in the graph, because the app counts from a calculated pitch slightly below the one you hear. The other curves come from your own recordings.</InApp>
    </>
  ) },
  { id: 'stiffness', title: 'How do you measure stiffness?', body: (
    <>
      <p>One number per string, called B, is enough to say where all its partials should be. <Ref to="fletcher">Fletcher (1964)</Ref> checked this on an upright piano, and the calculated partials fit the measured ones well.</p>
      <p><Ref to="young1952">Young (1952)</Ref> measured the plain steel strings of six pianos. From middle C up they were much alike, and the effect of stiffness doubled about every eight semitones. Below middle C, larger pianos had less of it. <Ref to="rigaud">Rigaud, David and Daudet (2013)</Ref> described the stiffness of a whole piano with one smooth line, which falls through the bass and rises through the treble. For the treble they took the average of six pianos, and it came close to Young’s.</p>
      <p>To get the number from a recording, <Ref to="rauhala">Rauhala, Lehtonen and Välimäki (2007)</Ref> guess it, compare the partials they expect with the ones they find, and correct the guess. <Ref to="hodgkinson">Hodgkinson and others (2009)</Ref> calculate it from every pair of partials and keep the middle value. <Ref to="thesis">Tuovinen (2019)</Ref> tried both methods on one grand piano. Hodgkinson’s predicted the partials better: it was typically 2 cents (hundredths of a semitone) off, and Rauhala’s 3.3.</p>
      <InApp>the main measurement works like Rauhala’s, with extra checks of our own. The highest notes have too few partials to measure well, so there the app leans on Young’s doubling every eight semitones and marks the note as estimated. Young didn’t measure the top octave. Stiffness can also jump where copper-wound strings change to plain steel, so record a few keys on both sides of that place.</InApp>
    </>
  ) },
  { id: 'curve', title: 'How do you make a tuning curve?', body: (
    <>
      <p>A tuning curve says how far each note should be from the plain, unstretched scale, in cents.</p>
      <h3 className="pt-2">By intervals, like a tuner</h3>
      <p>A tuner starts in the middle and works outward, listening to beats. <Ref to="lattard">Lattard (1993)</Ref> did this on paper for one octave in the middle of a grand piano, changing twelve notes by hand until the calculated beats seemed right. <Ref to="tuovinen">Tuovinen, Hu and Välimäki (2019)</Ref> let a computer go from string to string and compare each one with what was already tuned. On recordings of one grand it ended up about 5 cents from one tuner’s work, on average.</p>
      <h3 className="pt-2">By the least disorder in the sound</h3>
      <p>When partials of different notes line up, the sound of the whole piano is more orderly. <Ref to="hinrichsen">Hinrichsen (2012)</Ref> had a computer shift the notes in tiny steps to find the least disorder, or lowest entropy. On one upright the result looked like the tuner’s curve, but it came out a little different each time. <Ref to="szwajcowski">Szwajcowski and Pilch (2020)</Ref> made it repeatable by comparing only notes with the same name (all A’s, all C’s).</p>
      <h3 className="pt-2">By roughness</h3>
      <p>Two tones that are close but not equal sound rough. <Ref to="plomp">Plomp and Levelt (1965)</Ref> had listeners judge this with tones that have no overtones. <Ref to="giordano">Giordano (2015)</Ref> used their results to calculate the least rough octaves for one Steinway grand. Those octaves came close to what a tuner had done with that piano, though some bass notes were well off.</p>
      <p><Ref to="gracia">Gràcia and Sanz-Perela (2016)</Ref> looked in a similar way for the one size of semitone that’s best for the whole keyboard. They also tested simple rules, such as lining up a pair of partials in every fifth. If the strings are stiff enough, that tuning is less rough than the plain, unstretched scale. They assumed that all strings are equally stiff, which is roughly true only in the middle of a piano. Neither study asked listeners about the result, and Gràcia and Sanz-Perela used no real piano.</p>
      <h3 className="pt-2">By copying what tuners do</h3>
      <p><Ref to="rigaud">Rigaud, David and Daudet</Ref> worked out which partials line up in the octaves of three grands that looked well tuned. In the bass those were partials with high numbers, and toward the top of the keyboard they had low numbers. The choice varied a lot from octave to octave. From the average they calculated a curve for another piano.</p>
      <h3 className="pt-2">With a tuning device</h3>
      <p>This is how it’s done, not evidence that it’s better. The device in a <Ref to="sanderson">patent by Sanderson (1994)</Ref> measures three notes and picks one of nine stored curves. The one in a <Ref to="carpenter">patent by Carpenter (2003)</Ref> measures more notes while you tune and keeps correcting the curve. The maker of <Ref to="cybertuner">CyberTuner</Ref> offers a style in which twelfths (an octave plus a fifth) don’t beat, and says it works well on every size of piano. We found no listening test of it.</p>
      <InApp>the recommended curve, the Zweving curve, is our own method. It draws one smooth line of stiffness through all your notes, as Rigaud did, and calculates the octaves from it. How it does that, and which ideas come from others, is in <a href={CURVE.path} className={LINK}>How the Zweving curve works</a>. You can compare it with curves made by intervals and by the least disorder.</InApp>
    </>
  ) },
  { id: 'listeners', title: 'What do listeners prefer?', body: (
    <>
      <p>Here the studies disagree. <Ref to="martin">Martin and Ward (1961)</Ref>, at the piano maker Baldwin, recorded a small upright in three tunings. Eight music students and eight of the company’s researchers compared them in pairs. They chose an average stretch over no stretch 64% of the time, and 77% for music with octaves across the whole keyboard. Between that average and a tuning by ear there was no clear winner.</p>
      <p><Ref to="szwajcowski">Szwajcowski and Pilch (2020)</Ref> found no advantage in stretch. Seven pianists played a digital piano with the sounds of one upright. The tuning without stretch scored 71 out of 100, the tuner’s own 66 and the one with the lowest entropy 25. With only seven people, the difference between the first two could be chance. The authors think stretch mattered little because pianists mostly play in the middle.</p>
      <p><Ref to="shah">Shah and Välimäki (2020)</Ref> looked only at octaves high on the keyboard, with 16 listeners and one piano. An octave in which the 1st partial of the upper note lined up with the 2nd of the lower note scored 75. A professional’s tuning scored 69. In a few octaves the professional’s scored higher, but never clearly.</p>
      <p><Ref to="madsen">Madsen and Oxenham (2024)</Ref> ran seven online experiments with short pieces by Bach, each with 28 to 160 people. People heard that something was out of tune by the beats, but also because the partials no longer fit together. They noticed fifths that were too narrow more easily than ones that were too wide. The errors in these tests were large, though: 30 or 50 cents.</p>
      <InApp>you can choose a Mild, Normal or Wide stretch and compare. Mild tunes the octaves from A3 up the way Shah’s listeners liked best for high octaves.</InApp>
    </>
  ) },
  { id: 'unisons', title: 'How do the strings of one note affect each other?', body: (
    <>
      <p>Most notes have two or three strings, and they all push on the same bridge. <Ref to="weinreich1977">Weinreich (1977)</Ref> worked out what follows and measured a few middle notes of one grand: the sound first dies away fast, then slowly. Two strings with a tiny difference don’t have to beat, because they pull each other along. In a calculated example in his <Ref to="weinreich">later lecture (1990)</Ref>, beats only started when the strings were more than about 0.3 vibrations per second apart.</p>
      <p>So must the strings be exactly equal? <Ref to="kirk">Kirk (1959)</Ref> let 123 people, mostly students, compare recordings of one grand. They liked it best when the strings of a note were 1 or 2 cents apart. Exactly equal strings never came first. People with more musical training seemed to like smaller differences, but that could be chance.</p>
      <p>Sometimes a single string beats on its own. <Ref to="capleton">Capleton (2004)</Ref> showed on paper that the bridge can cause this, if it gives way more in one direction than in another. The beat spreads to the whole note, and a small difference between the strings can partly hide a slow beat. It wasn’t tested on a piano.</p>
      <InApp>the meter shows beats between the strings, but you decide by ear when they match.</InApp>
    </>
  ) },
  { id: 'humidity', title: 'What does the weather do to a tuning?', body: (
    <>
      <p><Ref to="young1949">Young (1949)</Ref> followed one 40-year-old grand in a living room for almost two years. When the relative humidity rose by 10 percentage points, the middle three octaves went up about 5 cents, about two weeks later. In one autumn the piano went down, by nearly the same amount over the whole keyboard.</p>
    </>
  ) },
  { id: 'open', title: 'What nobody has settled yet', body: (
    <>
      <p>We looked for these answers and didn’t find them. That doesn’t prove they don’t exist.</p>
      <ul className="flex list-disc flex-col gap-3 pl-5">
        <li><b>Does stretch sound better on a real piano?</b> The two studies that asked this disagree, and each used one upright. A better test would tune one piano several ways and let many people judge, without knowing which is which.</li>
        <li><b>How much should the bass be stretched?</b> Tuned pianos differ, and we found no listening test that compares the choices.</li>
        <li><b>How much should the top be stretched?</b> Shah’s listeners liked a small stretch there, while Jaatinen’s tuners went wider. But Shah’s listeners judged single octaves, and Jaatinen’s tuners tuned a whole keyboard.</li>
        <li><b>Is a calculated curve as good as a tuner’s ear?</b> In high octaves Shah’s listeners liked a calculated tuning better, and Szwajcowski’s pianists liked the calculated tuning with the lowest entropy much less. For tuning devices we found reports of contests with tuners, but no peer-reviewed study.</li>
        <li><b>Do people like the least rough tuning, or twelfths that don’t beat?</b> We found no listening test of either.</li>
        <li><b>Do good tuners leave tiny differences between strings on purpose?</b> Weinreich suspected so: it could make neighboring notes die away more evenly. Kirk reported such differences on concert grands just after tuning and thought they were deliberate, but didn’t test that. A test would be to see if a tuner makes the same differences twice.</li>
        <li><b>How much do other pianos drift with humidity?</b> The best numbers we found are from that one grand.</li>
      </ul>
      <p>Do you know a study we missed? <a href={`${REPOSITORY}/issues`} className={LINK}>Tell us on GitHub</a>.</p>
    </>
  ) },
  { id: 'sources', title: 'Sources', body: (
    <>
      <p>We read the whole paper, unless the list says otherwise. Our <a href={`${REPOSITORY}/tree/main/docs/literature`} className={LINK}>technical notes</a> say more about how each method works.</p>
      <SourceList of={SOURCES} />
      <h3 className="pt-3">Practice, not research</h3>
      <SourceList of={PRACTICE} />
    </>
  ) },
];

/** The page /piano-tuning-research: a review of the literature, also of what the app doesn't use. */
const ResearchPage: React.FC = () => (
  <DocumentPage
    path={RESEARCH.path}
    title="Piano tuning research: what’s known and what isn’t"
    intro={<>
      <p className="text-lg">Why do tuners stretch octaves, can a computer do it, and what do listeners prefer? Here’s what the research says, in plain words, including studies this app doesn’t use.</p>
      <p>Many of the studies are small: one piano, or a handful of listeners. We say how small, so you can judge for yourself.</p>
    </>}
    parts={PARTS}
  />
);

export default ResearchPage;
