import React from 'react';
import { CITE_PART } from '../citePart';
import DocumentPage, { type DocumentPart } from '../../../components/DocumentPage';
import { CURVE, TECHNICAL } from '../../../shared/documents';
import { SOURCES, type SourceId } from '../sources';
import { LINK } from '../technical/references';
import Formula from '../technical/Formula';
import Table from '../technical/Table';
import { AGAINST, apart, EXAMPLE, EXAMPLES, gain, key, LINE, mixture, ofPiano, PRESETS, REGIONS, STIFF, typical, weightsAt, type Region } from './data';
import { EVEN_MOST, EveryPianoFigure, LineFigure, RecordedFigure, STEP, StretchesFigure } from './figures';
import OctaveDrawing from './OctaveDrawing';
import { STEPS } from './settingsRows';

const FILES = 'https://github.com/niekverw/zweving_piano_tuner/blob/main';
const Out: React.FC<{ to: string; children: React.ReactNode }> = ({ to, children }) => <a href={to} className={LINK}>{children}</a>;
const Source: React.FC<{ of: SourceId }> = ({ of }) => <Out to={SOURCES[of].href}>{SOURCES[of].who.replace(/,.* and .*/, ' and others')} ({SOURCES[of].year})</Out>;
const CHOICES = <Out to={`${FILES}/docs/deviations.md`}>our list of choices</Out>;

const File: React.FC<{ name: string }> = ({ name }) => <Out to={`${FILES}/backend/engine/${name}`}>{name}</Out>;
/** Lines too long for the page scroll inside their box, also with the arrow keys. */
const Code: React.FC<{ children: string }> = ({ children }) => (
  <pre tabIndex={0} className="overflow-x-auto rounded-control border border-line p-3 text-sm">{children.trimEnd()}</pre>
);

const number = (v: number, digits = 1) => v.toFixed(digits).replace('-', '−');
/** How far below equal temperament a bass key lies on each stretch: three numbers in cents. */
const below = (piano: string, midi: number) => (['mild', 'normal', 'wide'] as const).map((s) => number(-new Map(ofPiano(piano, s)).get(midi)!, 0));

const STRETCHES = [['Mild', PRESETS.mild], ['Normal', PRESETS.default], ['Wide', PRESETS.wide]] as const;
const [BASS, A3, A4, TOP] = PRESETS.default.pair_anchors.map(([midi]) => midi);
const DOUBLE_FROM = PRESETS.default.double_octave_anchors[1][0];

const stiff = below(STIFF, 28);

const cell = (r: Region | null) => `${number(r!.typical)} (${r!.mean > 0 ? '+' : ''}${number(r!.mean)})`;
/** The table has the two parts of the bass; in the other two Normal and Wide are practically equal (a test checks that). */
const BASS_PARTS = [0, 1];
const bassMeans = AGAINST.map(({ normal }) => -normal[0]!.mean);
const grands = AGAINST.filter(({ name }) => name.includes('grand')), upright = AGAINST.find(({ name }) => name.includes('upright'))!;
const wideGains = Math.max(...grands.map(({ normal, wide }) => gain(normal[0]!, wide[0]!)));

const Step: React.FC<{ n: number }> = ({ n }) => <h3 className={n > 1 ? 'pt-2' : undefined}>{n}. {STEPS[n - 1].title}</h3>;

const PARTS: DocumentPart[] = [
  { id: 'idea', title: 'Why octaves are a bit wider than double', body: (
    <>
      <p>A piano string makes many tones at once. They’re called partials (overtones), and the 1st partial is the note itself. In an ideal string the 2nd partial would be exactly twice as high as the 1st, the 3rd would be three times as high, and so on. But a real string is stiff. That pushes all its partials up, and the high ones the most.</p>
      <p>An octave sounds smooth when a partial of the lower note lines up with a partial of the upper note, so that both are equally high. The partials of the lower note are pushed up, so you have to tune the upper note a little higher too. This extra width is called stretch. An octave needs more of it when the strings are stiffer, and also when you line up higher partials.</p>
      <p>In each octave only one pair of partials can line up exactly, so you have to choose which one. The Zweving curve chooses high partials in the bass, and gradually moves to lower ones toward the top. Here are three places on the keyboard. C4 is middle C, and A4 is the A above it.</p>
      <OctaveDrawing />
      <p>For notes above {key(TOP)} the distance to the note two octaves lower counts too. In this double octave the 4th partial of the lower note lines up with the 1st partial of the upper note (4:1).</p>
    </>
  ) },
  { id: 'steps', title: 'From recording to curve', body: (
    <>
      <Step n={1} />
      <p>You record 12 or more keys of your piano, one at a time. In each recording the app finds the partials and measures how far they’re pushed up. That tells it how stiff the string is, and it writes the stiffness as a number called B. The curve is calculated from the stiffness and not from the pitch of your notes, so your piano doesn’t have to be in tune when you record it.</p>
      <Step n={2} />
      <p>The app measures the stiffness of each note in two ways. If the two results are close, it takes the average. If they aren’t, it takes the more reliable one. Recordings that the app finds doubtful don’t count. The same goes for a stiffness that’s hardly possible for that key, or that’s too far from what the keys around it suggest.</p>
      <Step n={3} />
      <p>From the lowest key up, the stiffness first goes down, and then it rises again toward the top. The app draws a smooth line with that shape through the measurements. A measurement that’s far from the line has less influence on it. If the stiffness clearly jumps where the copper-wound bass strings end, the line gets a step there. So it helps to record a few keys on both sides of that place too. Near the top only a few notes can be measured well. That’s why the app also uses an average from older measurements of six pianos there, which helps to keep the line in place.</p>
      <LineFigure />
      <Step n={4} />
      <p>For every octave on the keyboard, the app looks up the stiffness of both notes on the line. Then it calculates how wide the octave has to be to line up the partials that were chosen for that part of the keyboard.</p>
      <Step n={5} />
      <p>The app starts at A4, which gets no stretch. Next it sets A3, one octave lower, and spreads the stretch of that octave evenly over the keys in between. From there it works outward, up to C8 and down to A0. It sets each of these notes from the note one octave closer to the middle.</p>
      <h3 className="pt-2">Keys without a value, and pianos without a curve</h3>
      <p>Keys that you didn’t record get their value from the line, and so do keys whose stiffness didn’t count. Only keys more than {LINE.bass_reach_keys} below the lowest usable note (one whose stiffness counts) get no value. The app needs at least {LINE.min_notes} usable notes to calculate a curve, and at least {LINE.min_bass_notes} of them have to be below middle C.</p>
    </>
  ) },
  { id: 'stretches', title: 'Mild, Normal, Wide and Even bass', body: (
    <>
      <p>You can choose how much stretch you want: Mild, Normal or Wide. All three use the same stiffness line, but they line up different partials.</p>
      <Table name="Octaves per stretch" caption="Which partials line up in an octave, by the lower note of that octave. Between these keys the change is gradual. Where two pairs are listed, the numbers in front say how much each pair counts. The last column says how much the double octave (4:1) counts. “Half” means as much as the single octave, and “fully” means that only the double octave counts."
        head={['Stretch', `${key(BASS)} and below`, key(A3), key(A4), `${key(TOP)} and up`, `4:1, from ${key(DOUBLE_FROM)} up`]}
        rows={STRETCHES.map(([name, { pair_anchors, double_octave_anchors }]) => [name, ...[BASS, A3, A4, TOP].map((midi) => mixture(weightsAt(pair_anchors, midi))), ['not', 'half', 'fully'][2 * weightsAt(double_octave_anchors, DOUBLE_FROM)[0]]])} />
      <StretchesFigure />
      <p>You record your own piano because a ready-made curve doesn’t fit every piano, mainly in the bass. From {key(A3)} to {key(96)} the eight curves below are at most {number(apart(A3, 96))} cents apart. At {key(28)} the highest and the lowest are {number(apart(28, 28), 0)} cents apart.</p>
      <EveryPianoFigure />
      <p><b>Even bass</b> is an extra choice that you can combine with Mild, Normal or Wide. It only changes something if the stiffness line has a step. Each bass note is set from the note one octave higher, so the step comes back in the curve one and two octaves lower, although the strings don’t change there. Even bass spreads each of those repeats over the six keys on both sides of it. The partials of the octaves there then line up slightly less well. On the {EXAMPLE}, which has its step at {key(STEP.midi)}, no key moves by more than {number(EVEN_MOST)} cents.</p>
    </>
  ) },
  { id: 'recorded', title: 'How close it comes to recorded tunings', body: (
    <>
      <p>We compared Normal and Wide with four real pianos that were in tune when they were recorded, as far as the papers about them say. The Kawai upright had just been tuned by ear, according to <Source of="szwajcowski" />. <Source of="rigaud" /> took the three grands to be well tuned because of their curves, but we don’t know who tuned them, or when.</p>
      <p>A curve doesn’t say how high the piano as a whole is tuned. So we first shifted each piano up or down until its middle part, from C3 to C6, lay on the curve. Because of that, the middle looks closer to the curve than the two ends.</p>
      <RecordedFigure />
      <Table numbers name="Recorded tunings against the curve" caption="How many cents the typical note (the median) was from the curve. The average is in brackets, and a minus sign means that the piano was tuned lower than the curve."
        head={['Piano', ...BASS_PARTS.flatMap((i) => ['Normal', 'Wide'].map((s) => `${REGIONS[i].name.replace('–', '\u2060–\u2060')} ${s}`))]}
        rows={AGAINST.map(({ name, normal, wide }) => [name, ...BASS_PARTS.flatMap((i) => [cell(normal[i]), cell(wide[i])])])} />
      <p>Above the bass the typical note is {typical(2, 3)} cents from Normal, and Wide changes that by less than 0.5 cents.</p>
      <p>This isn’t a fully independent test. We chose the width of the bass octaves with the Iowa Steinway and the Kawai. We had also used the paper by Rigaud and others, who studied all three grands.</p>
      <h3 className="pt-2">Where it does less well</h3>
      <ul className="flex list-disc flex-col gap-3 pl-5">
        <li><b>The lowest octaves.</b> From A0 to B1 all four pianos were tuned lower than Normal, by {number(Math.min(...bassMeans))} to {number(Math.max(...bassMeans))} cents on average. Wide’s average is closer there on all four. Normal is still the default, for two reasons. On the grands Wide is only about {number(wideGains, 0)} cents closer (on the Kawai {number(gain(upright.normal[0]!, upright.wide[0]!), 0)}, measured on {upright.normal[0]!.notes} notes). And on a piano with very stiff strings, Wide puts the lowest notes very far down.</li>
        <li><b>Very stiff bass strings.</b> On these the stretch you choose makes a big difference. On a {STIFF}, an electric grand with short strings, E1 ends up {stiff[0]} cents below equal temperament with Mild, {stiff[1]} with Normal and {stiff[2]} with Wide. None of the four pianos above has strings like that.</li>
        <li><b>Few keys recorded.</b> We calculated the curve again from only the 12 keys that the app marks to record first. On our eight pianos, most notes were then within 1 cent of the curve from all keys. The worst key was 0.4 to 5.4 cents off on seven of them, and 8.4 on a Henry F. Miller, whose stiffness jumps at F3. With three more keys there (D♯3, E3 and F♯3), its worst key was about 2 cents off.</li>
      </ul>
      <p>The technical review has more about <Out to={`${TECHNICAL.path}#stretch`}>the comparison</Out> (section 5) and about <Out to={`${TECHNICAL.path}#inconsistencies`}>wrong or missing measurements</Out> (section 8).</p>
    </>
  ) },
  { id: 'origin', title: 'Where it comes from', body: (
    <>
      <p>The method is our own, but we built it on the work of others:</p>
      <ul className="flex list-disc flex-col gap-3 pl-5">
        <li><b>The formula for the partials</b> was checked on an upright by <Source of="fletcher" />.</li>
        <li><b>The shape of the stiffness line</b> comes from <Source of="rigaud" />. They use the same rising part toward the top for every piano, while we fit it to each piano. They also found that tuned grands line up high partials in the bass and low ones at the top. On average they come to about 9:4.5 in the bass. Those are higher partials than our {mixture(weightsAt(PRESETS.default.pair_anchors, BASS))}.</li>
        <li><b>The older measurements</b> that help at the top are by <Source of="young1952" />, who measured the plain steel strings (the ones without copper) of six pianos.</li>
        <li><b>The partials we line up at A3 and A4</b>, and the idea of spreading the stretch evenly over the keys between those two, come from the <Out to="https://gitlab.com/tp3/Entropy-Piano-Tuner">Entropy Piano Tuner</Out>, by Hinrichsen and Wick.</li>
        <li><b>The two ways to measure stiffness</b> are called PFD and NMF. PFD is by <Source of="rauhala" />. NMF is by Rigaud and others, and our version is adapted from a Python program by Beici Liang.</li>
      </ul>
      <p>We chose the rest ourselves. For example, we line up 6:3 in the bass and not 4:2, because the four recorded tunings above lie lower than a curve with 4:2. You can read the reasons for our other choices in {CHOICES}.</p>
    </>
  ) },
  { id: 'formulas', title: 'The formulas', body: (
    <>
      <p>In the formulas every key has a number m, its MIDI number. A0 is 21, C4 is 60, A4 is 69 and C8 is 108. Partial n of a string with stiffness B has this frequency:</p>
      <Formula of="partials" />
      <p>Here f₀ is the pitch the string would have without stiffness. The curve says what f₀ should be. The 1st partial, which is the one you hear as the note, is 600 log₂(1 + B) cents higher.</p>
      <h3 className="pt-2">Which B counts</h3>
      <p>For each note we calculate B in two ways. The first value, B₁, comes from PFD. Where PFD fails, we fit the formula above to the partials ourselves. The second value, B₂, comes from NMF. We drop a value that isn’t possible for its key. If both are left and they’re close, B is their geometric mean, √(B₁B₂). If they aren’t close, B is B₁. We only use B₂ alone when there’s no B₁. Then we compare the note with the notes around it. Stiffness changes along the keyboard, so we first divide every B by Young’s rule, the usual stiffness for its key. If the result is too far from the median of the results around it, we drop that B. The limits are in the settings below.</p>
      <h3 className="pt-2">The stiffness line</h3>
      <Formula of="line" />
      <p>The first part of this sum falls through the bass (a ≤ 0), and the second part rises toward the top (a′ ≥ 0). If the line has a step, the whole sum is multiplied by e<sup>δ</sup> for the key of the step and all keys above it.</p>
      <p>We find the four numbers a, c, a′ and c′ with a weighted least-squares fit of ln B. At the top we add extra points on Young’s rule, one at every 4th key, which share one weight between them. For each point, r is its distance to the line in ln B, and w is its weight. With u = r√w, the point adds u²/2 to the misfit if |u| is at most ks, and ks|u| − (ks)²/2 if it’s more (<Out to="https://doi.org/10.1214/aoms/1177703732">Huber’s loss</Out>). Here k is {LINE.huber_k}, and s is the spread of the notes around the line. The fit makes the misfit, the total over all points, as small as possible.</p>
      <p>The spread s is 1.4826 times the median distance of the r’s of the notes from their own median, but at least {LINE.min_scale_ln}. We start with s = 0.3 and fit the line three times, and work out s again after each time. A fourth fit gives the line.</p>
      <p>Then we look for a step. We make the same fit again with a fifth number, δ, and try the step at one key after the other. We try every key from {key(LINE.break_min_midi)} to {key(LINE.break_max_midi)} that has at least 4 notes on both sides. We only keep the best step if it’s clear enough. That means that δ is at least {LINE.break_min_step_ln} up or down, and that the misfit gets at least {LINE.break_min_gain * 100}% smaller. The starting values and search limits are in the code.</p>
      <h3 className="pt-2">The octaves</h3>
      <p>Take the octave with key m as its lower note. This is how many cents it’s wider than exactly double:</p>
      <Formula of="octave" />
      <p>Here j = 1, 2, 3, 4 stands for 2:1, 4:2, 6:3 and 8:4. The weights w<sub>j</sub> are in the table under “Mild, Normal, Wide and Even bass”. Between the keys in that table they change in a straight line.</p>
      <h3 className="pt-2">The curve</h3>
      <p>The curve d(m) says how many cents key m is above equal temperament, or below it if d(m) is negative. It starts with d(69) = 0 and d(57) = −D(57), and runs in a straight line between those two keys. Below A3 we use the first of these two formulas, and above A4 the second:</p>
      <Formula of="below" />
      <Formula of="above" />
      <p>Above {key(PRESETS.default.double_octave_anchors[0][0])} the double octave counts too, for a share g. That share grows in a straight line from 0 to the value in the table at {key(DOUBLE_FROM)}, where “half” is 0.5 and “fully” is 1:</p>
      <Formula of="top" />
      <p>For a piano with A4 at 440 Hz, this is the frequency f₀ of each key:</p>
      <Formula of="pitch" />
      <h3 className="pt-2">Even bass</h3>
      <p>Say the step is at key k. It comes back at the keys e = k − 12, k − 24 and so on. At each of those, take how much the curve changes from key e − 1 to key e. Subtract the average of the change just before it and the change just after it, and call the result t. Then, for i = 0 to 5, lower key e + i by t(5.5 − i)/12 and raise key e − 1 − i by the same amount.</p>
    </>
  ) },
  { id: 'settings', title: 'The settings', body: (
    <>
      <p>These are the settings of Normal that matter most. They’re our own choice unless a source is named. All other settings, with their sources, are in <File name="settings.py" /> (steps 1 and 2) and <File name="zweving_curve.py" /> (steps 3 to 5).</p>
      {STEPS.map(({ title, settings }, i) => (
        <React.Fragment key={title}>
          <Step n={i + 1} />
          <dl className="border-t text-sm">
            {settings.map(({ what, value }) => (
              <div key={what} className="grid gap-x-6 border-b py-2 sm:grid-cols-[2fr_3fr]"><dt className="font-medium">{what}</dt><dd>{value}</dd></div>
            ))}
          </dl>
        </React.Fragment>
      ))}
    </>
  ) },
  { id: 'code', title: 'Use the code', body: (
    <>
      <p>These are the files that the app itself uses. The first one has the whole method from stiffness to curve. It needs Python 3.9 or newer, with numpy and scipy (<code>pip install numpy scipy</code>). The versions that we use are in <Out to={`${FILES}/backend/requirements.lock`}>requirements.lock</Out>. The license is GPL-3.0.</p>
      <ul className="flex list-disc flex-col gap-3 pl-5">
        <li><File name="zweving_curve.py" />: calculates the curve from the stiffness</li>
        <li><File name="pitch.py" />: finds the partials and measures the pitch</li>
        <li><File name="inharmonicity.py" />: measures the stiffness, with PFD and NMF</li>
        <li><File name="b_select.py" />: decides which stiffness counts</li>
      </ul>
      <p>To try it, save the first file and run this code in the same folder. It has the stiffness B of 10 keys of the Iowa Steinway.</p>
      <Code>{EXAMPLES.code}</Code>
      <p>It prints the curve at A1, A4 and A7, and after that the 1st partial of A7. All four are in cents from equal temperament.</p>
      <Code>{EXAMPLES.answer}</Code>
      <p>You can also do this for a piano in the app. Save <Out to="/api/sessions/10/download">the data of the Iowa Steinway</Out> as piano.json in the same folder. The code below then gives the same curve as the app, for every key.</p>
      <Code>{`import json\nfrom zweving_curve import zweving_curve\n\n${EXAMPLES.download}`}</Code>
    </>
  ) },
  CITE_PART,
];

/** The page /zweving-curve: our own method, first in words and then exactly enough to rebuild it. */
const CurvePage: React.FC = () => (
  <DocumentPage
    path={CURVE.path}
    title="How the Zweving curve works"
    intro={<>
      <p className="text-lg">A tuning curve says how high to tune each note of a piano. We call ours the Zweving curve. The app calculates it from how stiff the strings of your piano are, from the bass to the top.</p>
      <p>The first five parts have no formulas. The other three have the formulas, the settings and the code, for anyone who wants to build the curve themselves. The graphs were made from <Out to="/data/zweving-curve.csv">these measurements and curves</Out>.</p>
    </>}
    parts={PARTS}
  />
);

export default CurvePage;
