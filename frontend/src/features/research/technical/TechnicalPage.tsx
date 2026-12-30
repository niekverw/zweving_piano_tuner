import React from 'react';
import { CITE_PART } from '../citePart';
import DocumentPage, { type DocumentPart } from '../../../components/DocumentPage';
import { CURVE, TECHNICAL } from '../../../shared/documents';
import { comparisons, GRANDS, median, OTHERS, stiffness, studies } from './data';
import { ListeningFigure, StiffnessFigure, StretchFigure } from './figures';
import Formula from './Formula';
import { Cite, LINK, References, sourceIds } from './references';
import Table from './Table';
import { largestDistance, typical } from '../curve/data';
import type { SourceId } from '../sources';
import { octaveWidening } from './theory';

const Download: React.FC<{ file: string }> = ({ file }) => <a href={`/data/${file}.csv`} download className={LINK}>{file}.csv</a>;

/** A stored number as it is printed: a real minus, and a dash where there's none. */
const cents = (value: string | undefined) => (value ? value.replace('-', '−') : '–');
const B = (value: string | undefined) => (value ? Number(value).toFixed(6).replace(/(\.\d*?[1-9]\d?\d?)0*$/, '$1') : '–');

const bAt = (source: string, key: string) => stiffness.find((r) => r.source === source && r.key === key)?.B_line;
const farthest = largestDistance();
const INSTRUMENTS = [...OTHERS, ...GRANDS];
const STIFF_KEYS = ['F#1', 'C3', 'C4', 'A4', 'C6', 'C7']; // in the bass a key that all our instruments have
const STIFF_ROWS: [string, string][] = [
  ['Young 1952', 'Young, line'], ['Rigaud 2013', 'Rigaud and others, line'], ['Fletcher 1964 (Hamilton upright)', 'Fletcher, one upright'],
  ...INSTRUMENTS.map((name): [string, string] => [name, `${name}, fitted`]),
];

const [CP70, SPINET] = OTHERS, [STEINWAY] = GRANDS;
const ours = (key: string) => INSTRUMENTS.map((name) => ({ name, B: Number(bAt(name, key)) })).sort((a, b) => a.B - b.B);
const atA4 = ours('A4'), inBass = ours(STIFF_KEYS[0]);
const timesA4 = (atA4[atA4.length - 1].B / atA4[0].B).toFixed(1);
const timesBass = (Number(bAt(CP70, STIFF_KEYS[0])) / inBass[0].B).toFixed(0);
/** How far the B of a note typically is from the fitted line, in percent. */
const scatter = median(stiffness.filter((r) => r.B_measured).map((r) => 100 * Math.abs(Number(r.B_measured) / Number(r.B_line) - 1))).toFixed(0);
/** How wide the octave on A1 is as 2:1 and as 8:4, in cents: "0.3 to 4.9". */
const octaveOnA1 = (name: string) => [1, 4].map((j) => octaveWidening(j, Number(bAt(name, 'A1')), Number(bAt(name, 'A2')))).map((c) => c.toFixed(c < 10 ? 1 : 0)).join(' to ');

const Out: React.FC<{ to: string; children: React.ReactNode }> = ({ to, children }) => <a href={to} className={LINK}>{children}</a>;
const IOWA = 'https://theremin.music.uiowa.edu/MISpiano.html';
const IOWA_IN_APP = '/pianos/10/analysis';
const RWC = 'https://zenodo.org/records/17170844';

/** A method in section 8: its name with its references, and the text about it. */
const Method: React.FC<{ name: string; to?: SourceId[] | SourceId; children: React.ReactNode }> = ({ name, to, children }) => (
  <>
    <h3 className="pt-4">{name}{to && <span className="font-normal"><Cite to={to} /></span>}</h3>
    {children}
  </>
);

const PARTS: DocumentPart[] = [
  { id: 'scope', title: '1. Scope and search', body: (
    <>
      <p>This review asks four questions. How stiff are piano strings? How far do tuners stretch octaves? How do methods for calculating a tuning compare? What do listeners prefer? It also covers work on unisons and humidity where that limits the answers.</p>
      <p>This review covers work published up to November 2026. We searched in Crossref, in OpenAlex and with a general web search, and followed the reference lists of the papers we read. We included studies that measure or calculate inharmonicity, stretch or unisons in pianos, that calculate a tuning curve, or that let people judge or make such tunings. We also included a few studies without a piano, because the others lean on them. We left out patents, manuals and reports from tuners as evidence.</p>
      <p>We call this a technical review, not a systematic one. We didn’t write a protocol beforehand, no second reader repeated the selection, and we didn’t count what we rejected. Older work, work in other languages and theses are probably missing.</p>
      <p>The review rests on 26 publications. We read all of them in full, with small exceptions that the reference list names. Two of them, by Railsback, exist only as short abstracts. The list also names papers we know only from an abstract. The largest gaps there are Rasch and Heetvelt (1985) on inharmonicity and tuning, and Conklin (1999) on extra partials. We couldn’t find Railsback’s own data.</p>
      <p>We make Zweving, an app that calculates tuning curves. The one it recommends is the Zweving curve, our own method.</p>
    </>
  ) },
  { id: 'studies', title: '2. The studies', body: (
    <>
      <p>Most studies used one piano. Only four let people compare whole tunings, single octaves or unisons on piano sounds: those of Kirk, Martin and Ward, Shah and Välimäki, and Szwajcowski and Pilch.</p>
      <Table name="All studies" caption={<>Table 1. All studies, by year. Numbers in brackets are references. With the main limitation of each study: <Download file="studies" />.</>}
        head={['Study', 'Instruments', 'People', 'Kind', 'Main result']}
        rows={studies.map((s) => [<>{s.study}<Cite to={sourceIds(s.refs)} /></>, s.instruments, s.people, s.kind, s.result])} />
    </>
  ) },
  { id: 'theory', title: '3. Theory', body: (
    <>
      <h3>Partials of a stiff string</h3>
      <p>With pinned ends, partial n of a stiff string has the frequency</p>
      <Formula of="partials" />
      <p>Fletcher found that this fits the measured partials of an upright<Cite to="fletcher" />. <b>B</b> has no unit and grows with stiffness. The frequency f₀ is that of the same string without stiffness. Nobody hears it: the first partial that sounds is always a little higher.</p>
      <Formula of="first" />
      <p>By Young’s rule (section 4) that shift is 0.7 cent at A4 and 19 cents at C8. So a tuning curve must say whether it means f₀ or the first partial.</p>
      <h3 className="pt-2">Older coefficients</h3>
      <p>Young gives inharmonicity as b, in cents per n²<Cite to="young1952" />. For a small B:</p>
      <Formula of="young" />
      <p>So B = b / 865.6, and his 0.3 cent at middle C is B = 0.00035. Schuck and Young measured from the sounding first partial instead of from f₀<Cite to="schuck" />. Their slopes per n² convert in the same way as long as B is small, but their deviations don’t include the shift of the first partial.</p>
      <h3 className="pt-2">How wide an octave becomes</h3>
      <p>Let partial 2j of the lower note (L) line up with partial j of the upper one (U). For j = 1, 2 and 3, tuners speak of 2:1, 4:2 and 6:3 octaves. The condition is</p>
      <Formula of="match" />
      <p>This gives the width beyond an exact octave, in cents of f₀. The approximation holds for a small B that is the same in both strings:</p>
      <Formula of="widening" />
      <Table numbers name="Octave widening" caption="Table 2. Cents beyond an exact octave when both strings have the same B, calculated with the exact formula." head={['B', '2:1', '4:2', '6:3']}
        rows={[1e-4, 4e-4, 1e-3, 3.6e-3, 1e-2].map((b) => [String(b), ...[1, 2, 3].map((j) => octaveWidening(j, b, b).toFixed(1))])} />
      <p>The choice of partials therefore matters as much as the stiffness: a 4:2 octave is stretched four times as far as a 2:1 octave, and a 6:3 octave nine times. With unequal strings the higher note’s B counts too. In the treble, where B rises fast, that makes the octave narrower than Table 2 suggests.</p>
      <h3 className="pt-2">Beats</h3>
      <p>If partial p of the lower note and partial q of the upper one nearly line up, they beat at the difference of their frequencies:</p>
      <Formula of="beat" />
      <p>Only one pair in an octave can be free of beats. Take the octave A4 to A5 with B from Young’s rule. If you tune it as 2:1, its 4:2 pair is 2.3 cents apart near 1,760 Hz, which is about 2.3 beats per second.</p>
    </>
  ) },
  { id: 'stiffness', title: '4. Stiffness in numbers', body: (
    <>
      <p>Young measured the plain strings of six pianos. He summed them up as 0.3 cent per n² at middle C, doubling every eight semitones above it<Cite to="young1952" />. At A4 his six pianos range from 0.57 to 0.76 cent per n², or B = 0.00066 to 0.00088. In single pianos it doubles every 6.4 to 8.4 semitones (our conversion of his Table II).</p>
      <p>Rigaud and others fitted a line to the mean of six other instruments, from C4 to C8: ln B = 0.0926 m − 13.64, with m the MIDI number<Cite to="rigaud" />. That doubles every 7.5 semitones. The two lines differ by 11% at middle C and 10% at C7 (where Young’s line is already an extension), in opposite directions. So two samples 60 years apart give nearly the same stiffness in the treble.</p>
      <p>Fletcher’s largest measured value was 0.024, at the top note of one upright<Cite to="fletcher" />. Young’s line gives 0.022 at C8 and Rigaud’s 0.026, but the highest strings Young measured are around B6.</p>
      <p>We measured eight instruments: a Yamaha CP70 (an electric grand with short strings), a Henry F. Miller spinet, a Kawai K18 upright, a sampled piano and four grands. One grand is a Steinway B, recorded by the University of Iowa. The others, a Steinway, a Bösendorfer and a Yamaha, are from the <Out to={RWC}>RWC Music Database</Out>.</p>
      <p>In the treble the eight are much alike, and in the bass they’re far apart (Figure 1). At A4 their fitted values differ by a factor of {timesA4}. At F♯1 the CP70 has {timesBass} times the B of the {inBass[0].name}. The B of a single note is typically {scatter}% from the fitted line.</p>
      <p>Published bass values are scarce. Rigaud and others show the three RWC grands, with B between about 0.00005 and 0.0002 in the bass (our reading of their figures). On two consoles, Schuck and Young found a slope for F1 that was 1.4 to 1.7 times as large as on a grand<Cite to="schuck" />.</p>
      <StiffnessFigure />
      <Table numbers name="Stiffness at six keys" caption={<>Table 3. B at six keys. Fletcher’s values are our calculation from the string sizes in the paper. A dash means no value. Data for all keys: <Download file="stiffness" />.</>} head={['Source', ...STIFF_KEYS.map((k) => k.replace('#', '♯'))]}
        rows={STIFF_ROWS.map(([source, name]) => [name, ...STIFF_KEYS.map((k) => B(bAt(source, k)))])} />
      <p className="text-sm">A <Out to="https://doi.org/10.1121/1.1919187">correction to Fletcher’s paper</Out> was published, but we haven’t been able to read it. It could change the values in Fletcher’s row.</p>
      <p>Some cautions about our own values:</p>
      <ul className="flex list-disc flex-col gap-3 pl-5">
        <li>From E5 up, our measurement uses Young’s rule as a starting assumption when a note has few usable partials. So agreement with Young there isn’t independent evidence.</li>
        <li>Our four grands are also among the six instruments behind the line of Rigaud and others. Only the other four are new.</li>
        <li>We only have every third key of the Kawai. The sampled piano isn’t 88 separate strings: some of its recordings serve several neighboring keys, shifted in pitch, so its stiffness rises in steps.</li>
      </ul>
    </>
  ) },
  { id: 'stretch', title: '5. Stretch in numbers', body: (
    <>
      <h3>Averages of tuners</h3>
      <p>Railsback measured 16 grands and 12 uprights right after tuning and averaged the grands<Cite to={['railsback', 'railsbackStudy']} />. He published no values. The curve survives as a graph in Schuck and Young, who say only that it is an average of 16 pianos<Cite to="schuck" />. We infer that these are the 16 grands. We read all 87 keys from that graph; it has no C8. Jaatinen and Pätynen write that Railsback measured 16 uprights, which doesn’t match Railsback’s own summary<Cite to="jaatinen2022" />.</p>
      <p>The average is −33.6 cents at A0, −9 at C2, −0.6 at C4, 1.5 at C6, 13.8 at C7 and 37.4 at B7. No spread was published, so we can’t say how typical it is for one piano.</p>
      <p>Jaatinen and Pätynen had 15 tuners tune a keyboard of computer-made tones over headphones<Cite to="jaatinen2022" />. With the partials of a Steinway D, the 11 most experienced ended at about −17 cents at A0 and 25 at A7. With exact partials the curve was almost straight (−1.6 at A0). The authors’ 95% intervals for the two kinds of tones don’t overlap anywhere on the keyboard. They conclude that inharmonicity is the main reason for stretch.</p>
      <p>This page leans on that result more than on any other, but we can’t recalculate it. We couldn’t find the tones, the tuners’ settings or the analysis, and could only read the curves from a graph. The drawn line passes about 1.4 cents below zero at A4, although A4 was fixed.</p>
      <StretchFigure />
      <h3 className="pt-2">Which partials tuners match</h3>
      <p>Rigaud and others worked backward from three grands that looked well tuned, one of them the Iowa Steinway<Cite to="rigaud" />. On average they found roughly 9:4.5 octaves in the bass, 4:2 in the middle and 2:1 at the top. In their mean line, partial 2ρ of the lower note lines up with partial ρ of the upper one, with ρ about 4.6 for the octave on A0, 3.8 on A2, 1.9 on A4 and 1.1 on A6 (read from their Fig. 9, within about 0.1; <Download file="octave-types" />). Single octaves scatter from under 3 to over 7 in the bass.</p>
      <p>The Zweving curve uses 6:3 from C2 down, so its bass is narrower than theirs. We compared 4:2 and 6:3 with four recorded tunings: the three grands above and the upright of Szwajcowski and Pilch. We left out doubtful recordings and estimated pitches, and first shifted each piano as a whole so that its median difference from C3 to C6 was zero.</p>
      <p>From A0 to B1 the average of each piano lies below both curves: 4 to 21 cents below the one with 4:2 and 2 to 15 below the one with 6:3. The largest distance from 6:3 is {farthest.cents} cents, at {farthest.key} on the {farthest.name}. The app’s widest stretch has 8:4 octaves in the bass. Its average is closer than that of 6:3 on all four pianos from A0 to B1. From C2 to B2 it gains less, and on the Iowa Steinway 6:3 is closer.</p>
      <p>From C3 to C6 the typical note is {typical(2)} cents from the curve with 6:3, and from C♯6 to C8 {typical(3)} cents, without the upright, which has no usable notes there.</p>
      <p>We chose 6:3 with the Iowa Steinway and the upright, and tried the other two grands after that. A fifth piano, a Yamaha grand that Rigaud and others call out of tune, doesn’t count here; its bass lies above both curves. So that’s four tunings and no listening test, and none of these pianos has very stiff bass strings.</p>
      <p>How much the choice matters depends on the piano. For the octave on A1, going from 2:1 to 8:4 changes the width from {octaveOnA1(STEINWAY)} cents on the Iowa Steinway, but from {octaveOnA1(SPINET)} on the spinet and from {octaveOnA1(CP70)} on the CP70.</p>
      <h3 className="pt-2">Calculated curves against one tuner</h3>
      <Table numbers name="Calculated tunings against a tuner" caption={<>Table 4. Calculated tuning minus the tuner’s, in cents. Rms is the root mean square of the differences. Data and the origin of each value: <Download file="tuner-comparisons" />.</>} head={['Study', 'Method', 'Keys', 'Mean', 'Rms']}
        rows={comparisons.map((c) => [`${c.study}, ${c.piano}`, c.method, `${c.range.replace(' to ', '–')} (${c.keys})`, cents(c.mean_minus_tuner), c.rms])} />
      <p>None of these numbers can be judged without knowing how far one tuner is from another, or from their own work a week later. We found no study in which several tuners tuned the same real piano more than once. Railsback compared four tuners, on three grands each, and found about the same pattern with differences at the ends, but he gives no numbers<Cite to="railsbackStudy" />.</p>
      <p>The 5.1 cents of Tuovinen and others is a best case, because they chose the intervals that came closest to that tuner<Cite to="tuovinen" />. Hinrichsen writes that even the small ups and downs of the two curves are highly correlated, but gives no number<Cite to="hinrichsen" />. Giordano compares the least rough octaves with one tuner only in graphs, and we couldn’t find the data behind them<Cite to="giordano" />.</p>
    </>
  ) },
  { id: 'methods', title: '6. Methods', body: (
    <>
      <h3>What each method aims for</h3>
      <Table name="Methods" caption="Table 5. Methods for calculating a tuning. The first six are in our app. Repeatability is that of the calculation on the same recordings, not of recording a piano again. The app uses the same random numbers every time, so there the entropy methods repeat too."
        head={['Method', 'Aims for', 'Needs', 'Free choices', 'Repeatability']}
        rows={[
          [<><Out to={CURVE.path}>Zweving curve</Out> (ours)</>, 'High partials line up in the bass, low ones at the top', 'B of many notes, for a smooth line through them', 'Which partials line up where; the shape of the line; Young’s rule at the top', 'Same result every time'],
          [<>2:1 octaves<Cite to="schuck" /></>, 'Partial 2 lines up with partial 1 in every octave', 'B of every note, by one of two estimates (PFD, NMF) or both', 'How to fill the keys inside an octave; the estimate', 'Same result every time'],
          [<>Tuner’s intervals<Cite to={['tuovinen', 'thesis']} /></>, 'Beats of octaves, fifths, tenths and others near those of equal temperament, key by key', 'B and f₀ of every note', 'Order of tuning; intervals per region; temperament', 'Same result every time, but one bad note passes its error on'],
          [<>Entropy, limits per octave<Cite to="szwajcowski" /></>, 'Least entropy among notes with the same name', 'Recordings of all keys', 'Limits per octave, set for one upright; smoothing', 'The authors got the same result three times'],
          ['Entropy Piano Tuner (program by Hinrichsen and Wick)', 'Least entropy, searched around a stretched curve', 'The same', 'Starting curve and how far to move from it', 'Differs from run to run'],
          [<>Generic stretch<Cite to={['railsbackStudy', 'schuck']} /></>, 'The average of tuned grands', 'Nothing', 'Smoothing; one average B to turn first partials into f₀', 'Fixed'],
          [<>Entropy, all keys<Cite to="hinrichsen" /></>, 'Least entropy of the spectra of all keys added together', 'Recordings of all keys', 'Weighting for the ear; size of a step; when to stop', 'Differs from run to run'],
          [<>Least roughness<Cite to={['giordano', 'gracia']} /></>, 'Least sensory dissonance of octaves, or of all intervals', 'Strength and frequency of the partials', 'Weighting of the partials; which intervals count', 'Not reported'],
          [<>Octave types<Cite to="rigaud" /></>, 'The octaves of an average of tuned grands', 'B of a few notes', 'Shape of the change from bass to treble', 'Not reported'],
        ]} />
    </>
  ) },
  { id: 'listening', title: '7. Listening tests side by side', body: (
    <>
      <p>Three studies asked people to judge stretch on piano sounds. Figure 3 has their scores and Table 6 their designs.</p>
      <ListeningFigure />
      <Table name="Designs of the listening tests" caption={<>Table 6. How the tests were done. Scores and intervals: <Download file="listening-tests" />.</>}
        head={['Study', 'Sounds', 'Listeners', 'Question', 'Answers behind a score']}
        rows={[
          [<>Martin and Ward 1961<Cite to="martin" /></>, 'Recordings of one 36-inch spinet in three tunings, one tuner', '8 music students (twice) and 8 staff of the piano maker Baldwin', 'Which of two is better tuned or more pleasant?', '24 votes per pair; 144 to 1,008 per score'],
          [<>Shah and Välimäki 2020<Cite to="shah" /></>, <>Single octaves on one player piano, retuned by computer. Upper notes F6 to D7 in the text, D6 to D7 in the <Out to="https://research.spa.aalto.fi/publications/papers/applsci-tuning/">posted sound files</Out></>, '16 with a background in acoustics or audio', 'Score from 0 to 100, tunings side by side', '256: 16 people, 8 octaves, 2 times'],
          [<>Szwajcowski and Pilch 2020<Cite to="szwajcowski" /></>, 'Samples of one upright, every third key recorded, played on a digital piano', '7 pianists, about 20 minutes each', 'Score from 0 to 100, tunings hidden', '7'],
        ]} />
      <h3 className="pt-2">What they show</h3>
      <ul className="flex list-disc flex-col gap-3 pl-5">
        <li><b>Martin and Ward.</b> Listeners preferred an average stretch to none on a small spinet, and more so when octaves ran over the whole keyboard (77%). A tuner’s work and the average curve came out even (53 to 47). For chords in the bass the text reports no significant difference, but Table II marks the 63% for stretch as significant at 1%.</li>
        <li><b>Shah and Välimäki.</b> In high octaves, 2:1 scored best overall. In a few octaves the professional’s tuning had a higher average, but never clearly.</li>
        <li><b>Szwajcowski and Pilch.</b> No stretch scored 4.9 points above the tuner’s tuning, but the 95% interval of that difference runs from −25 to 34 (our calculation from paired scores). So this test neither supports nor contradicts Martin and Ward. Only the low score of the lowest-entropy tuning stands out from the rest.</li>
      </ul>
      <h3 className="pt-2">How sure the scores are</h3>
      <ul className="flex list-disc flex-col gap-3 pl-5">
        <li><b>Martin and Ward.</b> We could use only totals of votes. If every vote were independent, 63.5% would have an interval of 60.5 to 66.4. If instead each listener had always made the same choice, 16 people would give about 40 to 82. The truth lies between, and the paper doesn’t say where.</li>
        <li><b>Shah and Välimäki.</b> Their printed intervals seem to treat all 256 ratings as independent: a half-width of 2.5 points fits that number with a standard deviation of about 20 points. Sixteen people rated several times each tell us less than 256 different people would. We couldn’t find the ratings per listener, so we can’t recalculate the intervals by person.</li>
        <li><b>Szwajcowski and Pilch.</b> They only draw their intervals. We calculated the mean ± 2.45 standard errors from the seven printed scores, which is wider than the bars in their figure.</li>
      </ul>
      <h3 className="pt-2">Why we don’t pool them</h3>
      <p>A pooled number would have no clear meaning. One test asks for a choice, the others for a score. One plays chords and runs, one single octaves and one leaves the music to the pianist. “No stretch” is compared with an average curve in one test, and with a tuner’s own tuning in another. The listeners differ in training and had different tasks.</p>
      <h3 className="pt-2">Related tests</h3>
      <p>Kirk let 123 people compare unisons on one grand. A difference of 1 or 2 cents between the outer strings ranked first in all seven items<Cite to="kirk" />. The paper gives only ranks, so the size of the preference is unknown. The abstract says that trained listeners prefer smaller differences than untrained ones do, but the paper’s own test found no significant difference between the groups at 5%.</p>
      <p>Madsen and Oxenham tested mistuned intervals in short pieces by Bach with 28 to 160 people per experiment<Cite to="madsen" />. Compressed fifths were noticed more easily than stretched ones. In their first experiment, whether an interval was compressed or stretched explained much of the variation (partial ω² 0.69, 95% interval 0.59 to 0.76). But the errors were 30 or 50 cents. The <Out to="https://osf.io/t74cr/?view_only=c6729d5c9c1345249abcb0bdcae9552d">answers and the script</Out> are public, so you can repeat the analysis.</p>
      <p>Jaatinen and others found that 36 musicians set octaves of orchestral tones wide, by about 6 cents on A4 according to their fitted curve<Cite to="jaatinen2019" />. The notes came one after the other, over headphones. So hearing seems to add some stretch without any beats, and a method that only matches partials leaves that out. We couldn’t find the tones or the answers, so we can’t recalculate the 6 cents.</p>
    </>
  ) },
  { id: 'inconsistencies', title: '8. Limitations by method', body: (
    <>
      <p>Here’s what to watch for if you use a paper’s numbers or rebuild its method. <Out to="https://github.com/niekverw/zweving_piano_tuner/blob/main/docs/deviations.md#in-short">Our versions differ from the papers</Out>, so a problem in ours doesn’t prove that the published method fails.</p>
      <p>We could run four methods on recordings that their own papers used: the entropy method of 2020, PFD, MAT and NMF. For those we say how close we came, what the paper leaves open and what we chose. All findings, with page numbers, are in <Download file="limitations" />.</p>
      <p>The first five methods calculate a tuning. The last three measure the stiffness of a string (B) from a recording.</p>

      <Method name="Tuner’s intervals, 2019" to={['tuovinen', 'thesis']}>
        <p>This method tunes key by key, so a wrong B is passed on from string to string. We found no check for that in the paper, so leave out a note when its intervals contradict each other. We tried the method on four of our instruments: the CP70, the spinet, the Iowa Steinway and the sampled piano. Without such a check, single bass notes on two of them ended more than 250 cents (two and a half semitones) from our Zweving curve. Part of that may be our version of MAT (see below), which it uses.</p>
        <p>If you rebuild it, you have to choose between fifths and fourths from E3 down to F♯2: the text has fifths, which we used, and Fig. 7 has fourths.</p>
        <p>The paper compares the result with one tuner’s work on one grand. We can’t recalculate that, because we couldn’t find the recordings, the values per key or the program.</p>
      </Method>
      <Method name="Entropy, all keys, 2012" to="hinrichsen">
        <p>Entropy measures how spread out all the partials together are, and this method looks for the tuning where it’s lowest. On the same four instruments, our version stayed close to equal temperament, without the stretch of Fig. 9. The cause may be in our version, so don’t judge the method by that.</p>
        <p>If you rebuild it, you have to choose how to add up the keys: section 6 adds their power, the appendix their levels in decibels. Don’t use the B of up to 0.4 that the text gives for treble strings, because the paper’s own Fig. 4 ends near 0.02.</p>
        <p>The paper compares the result with one tuner’s work on one upright. We can’t recalculate that either: we couldn’t find the recordings, the tuner’s values or the program.</p>
      </Method>
      <Method name="Entropy, limits per octave, 2020" to="szwajcowski">
        <p>This method tunes each note name separately: all A’s together, then all C’s, and so on. It was tested on samples of one upright, with one tuner and seven pianists. They rated the tuning with the lowest entropy worst of the four, and the authors don’t recommend the method in its current state.</p>
        <p>We ran our version on the same samples. On 22 of the 24 keys that the paper calculated it was typically 5 cents from the paper’s tuning (Table 2). The furthest was A0, at 52 cents.</p>
        <p><b>What the paper leaves open.</b> It leaves out everything below a sound level of 10⁻¹² (p. 4), but doesn’t say on what scale, which of the two channels it used, or how much of each sample. We took samples from −1 to 1, divided the spectrum by its length, averaged the channels and used 4 seconds. For louder or softer pianos we move that sound level up or down with them. These choices matter: with the whole samples the typical difference was 12 cents, and with settings picked to match the paper’s results it was 2.5.</p>
        <p>We also tuned our eight pianos with it. Where neighboring keys were recorded, the tuning jumped by 3 to 13 cents on average from one key to the next, because each note name is tuned separately. So compare each key with its neighbors. The search uses random numbers, so run it more than once: between three runs, 1 to 22 keys per piano differed by more than 2 cents, and by 50 at most.</p>
        <p>The <Out to="https://archive.org/details/K18UprightPiano">piano samples</Out> are public, and you can play the medium-loud ones in <Out to="/pianos/12/analysis">our app</Out>. The paper prints every score and the tuning it calculated, but only draws the tuner’s own tuning (Fig. 6). We couldn’t find the program.</p>
      </Method>
      <Method name="Entropy Piano Tuner, program by Hinrichsen and Wick">
        <p>This <Out to="https://gitlab.com/tp3/Entropy-Piano-Tuner">public program</Out> is later than the 2012 paper and works differently. We found no paper about it. In ten runs of our version on one grand, each with other random numbers, a key typically varied by 2 to 3 cents, and by 12 at most. So differences of a few cents between two runs mean nothing.</p>
      </Method>
      <Method name="Zweving curve, ours">
        <p>No listening test has tried our own method, so we don’t know if it sounds better than another one. We chose most of its settings on the CP70, the spinet, the Iowa Steinway and the sampled piano, and some later with our other pianos in view. So our eight pianos aren’t an independent test.</p>
        <p>We calculated the curve again from 24 keys: every other key up to C4, and then each C and F♯ up to C6. We also tried 11 versions of that pattern, each moved by a few keys. Each time we looked for the recorded key that was furthest from the curve with all keys. On seven pianos that key was typically 0.1 to 2.5 cents off, and 5.0 at most (on the CP70). The Kawai has too few recordings for this.</p>
        <p>Doubtful notes don’t count. One missing note moved the curve by at most 4.1 cents on our eight pianos. Near the top several are often missing in a row, and there the line leans on Young’s rule. A wrong B matters more when the strings are very stiff: if the B of one key below C4 is measured as twice or half what it really is, the curve of the CP70 moves by up to 7 cents, and that of the Iowa Steinway by up to 1.8.</p>
        <p><Out to={CURVE.path}>How the Zweving curve works</Out> has the formulas, the settings, the code and a comparison with four recorded tunings. Our measurements are public, and you can play the recordings in the app. The output of the runs in this section isn’t published.</p>
      </Method>
      <Method name="PFD, 2007" to="rauhala">
        <p>PFD (partial frequencies deviation) adjusts B until the calculated partials match the measured ones. It was tested on 35 computer-made tones and 35 recordings of one grand, named A0 to G3. The paper didn’t test higher keys. On three pianos, a version close to its text was often far off above about C5, so use PFD for the bass and middle.</p>
        <p>We ran our version on the same tones and recordings. On the tones its error was 0.0000019 (rms), or about 1% of B on average, against 0.0000012 in the paper. On the recordings it was typically 3% from the paper’s values, which we read from Fig. 3, and 10% at most. A version that follows the paper more closely was typically 1% off, and 6% at most.</p>
        <p>If you program it yourself, follow Fig. 2. The text says the opposite about when to raise B, and that moves B the wrong way. Leave out the loud recordings named B♭0 and B0: they’re one and the same, and sound like C1.</p>
        <p>The <Out to="https://research.spa.aalto.fi/publications/papers/icmc07-pfd/">authors’ program</Out>, the <Out to="https://research.spa.aalto.fi/publications/papers/pfd/">computer-made tones</Out> and the <Out to={IOWA}>piano recordings</Out> are public, and <Out to={IOWA_IN_APP}>our app</Out> has a recording of that piano for every key but the lowest.</p>
      </Method>
      <Method name="MAT, 2009" to="hodgkinson">
        <p>MAT (median-adjustive trajectories) calculates B from pairs of partials and takes the median, the middle value. It was tested on 16 notes of one grand, and judged only by the authors’ own measure of error. The paper doesn’t say exactly how that error is calculated, so we compared B itself, read from Fig. 10.</p>
        <p>On the same 16 notes, the version in our app was within 10% of the paper on 13. It was about a quarter off on F1, and far off on A1 and C♯2. So check a single value against its neighbors.</p>
        <p><b>What the paper leaves open.</b> It describes in two ways how wide to search for each partial. With the paper’s other settings and a search 4 steps of the spectrum wide, 12 of 16 notes were within 10%, and the top four failed. With a sixteenth of the pitch, 15 were within 10%, and only F5 failed. Either way, F1, A1 and C♯2 came out within 5%.</p>
        <p>The <Out to={IOWA}>recordings</Out> are public (most are also in <Out to={IOWA_IN_APP}>our app</Out>), and so is a <Out to="https://github.com/saintmatthieu/median-adjustive_trajectories">later version of the program</Out>, on an account in the first author’s name.</p>
      </Method>
      <Method name="NMF, 2013" to="rigaud">
        <p>NMF (non-negative matrix factorization) fits a model of all partials to the whole spectrum. It was tested on five pianos and a synthesizer. None had very stiff bass strings (B up to about 0.0002).</p>
        <p>We ran our version, adapted from a program by Beici Liang, on three of those pianos and compared it with the values that the paper draws for each key (Figs. 7, 8 and 10). It was typically within 1% of the paper’s B and 0.3 cent of its pitch. That’s on 158 of the 264 keys. On the others, mostly above C5, our version gives no B.</p>
        <p><b>What the paper leaves open.</b> It starts every piano from one typical stiffness line (p. 3113), but doesn’t say how it started on the 35 computer-made tones of PFD. The start matters a lot: a version written from the paper’s text, with that line, got stuck on the lowest 17 of those tones and in the bass of our two instruments with the stiffest bass strings.</p>
        <p>So ours starts from the B that we measured another way, once 10% above it and once 10% below, and counts only if both end at the same value. That gave an average error of 0.12% on the tones, against 0.33% in the paper.</p>
        <p>From C7 up, don’t take B as measured. Few partials are left there, and in the paper’s figures B is typically within 1% of the line that the method starts from.</p>
        <p>The recordings of the <Out to={RWC}>three pianos</Out> and of the <Out to={IOWA}>Steinway</Out> are public. We couldn’t find the authors’ program, and couldn’t open the supplement that the paper names for all its results.</p>
      </Method>

      <h3 className="pt-4">How much can be recalculated</h3>
      <p>Of the 11 studies since 2000 with measurements or listeners, we found all the data for three, part of it for three, and nothing for five. Not finding data doesn’t mean that the results are wrong. What we found for each study is in <Download file="studies" />. Before about 2000 sharing data wasn’t usual, so for older studies it says what the paper prints.</p>
    </>
  ) },
  { id: 'gaps', title: '9. Gaps, and studies that would fill them', body: (
    <>
      <p>The sample sizes below are rough. They assume a two-sided test at 5% and a power of 80%.</p>
      <h3 className="pt-2">Does stretch sound better, and on which pianos?</h3>
      <p>The literature has one spinet and one set of upright samples. We propose one concert grand, one small upright and one spinet, each tuned by a professional in three ways: no stretch, 2:1 and the tuner’s own. Record the same three pieces, one of which spans the keyboard. Each listener hears every pair blind and in random order, and the analysis counts listeners, not votes. If 60% prefer one tuning in a single choice, you need 194 listeners per comparison. If it’s 64%, as in Martin and Ward, you need 98.</p>
      <h3 className="pt-2">How wide should the bass be?</h3>
      <p>We found no listening test of this. Take three pianos with B near 0.0001, 0.0004 and 0.001 at A1. Retune only the notes below C3, as 2:1, 4:2, 6:3 and 8:4 octaves, and let the same people score all four. The paired scores of Szwajcowski and Pilch (no stretch minus tuner) have a standard deviation of 32 points. With that value, 80 listeners can show a difference of 10 points and 20 listeners one of 20 points.</p>
      <h3 className="pt-2">How far apart are tuners?</h3>
      <p>Without this number, “5 cents from a tuner” means little. Let eight tuners each tune the same grand five times by ear, on different days, with the piano put out of tune in between and the humidity recorded. That gives 32 degrees of freedom for the spread within a tuner, enough to know it to about −20% to +32%. A second, smaller piano shows whether the spread depends on stiffness. Any method can then be judged by whether it falls inside the spread of tuners.</p>
      <h3 className="pt-2">How stiff are bass strings and top strings?</h3>
      <p>The bass of real pianos is hardly documented, and at the top the published lines lean on few notes. Measure every string of about 22 pianos in three size classes. We base this on Young’s Table II, where B at A4 varies by about 12% between eight pianos: 22 then give the mean within 5%. In the bass the variation is larger, so there the aim is a range, not a mean. The recordings have to reach beyond 14 kHz to catch three partials of C8. The data should be public, per string.</p>
      <h3 className="pt-2">Do random searches agree?</h3>
      <p>Papers on entropy tuning should report at least ten runs with different random numbers on several pianos, and the spread per key. This needs only computer time.</p>
      <h3 className="pt-2">Limitations of this review</h3>
      <ul className="flex list-disc flex-col gap-3 pl-5">
        <li>One team searched, selected, read and calculated.</li>
        <li>Many numbers come from figures. We give the reading error, but an error in the original drawing would pass unseen.</li>
        <li>Intervals that we calculated rest on totals or on seven scores, with the assumptions named above.</li>
        <li>The eight instruments that we measured aren’t a sample of pianos. Four are grands, one is electric, and one is a set of samples. We used one recording per key.</li>
        <li>Two of them, the spinet and the Yamaha CP70, were out of tune when recorded. That shifts B by a few percent (about 6% for a string 50 cents too low). That’s small compared with the differences in section 4.</li>
        <li>Our measurements of B and f₀ come from one program, ours. An error in it would affect all of them. On the three grands that Rigaud and others draw key by key, it agrees with their values: typically within 3% for B and 1 cent for the first partial. We have no B for most keys above A6 there.</li>
      </ul>
    </>
  ) },
  CITE_PART,
  { id: 'references', title: 'References', body: <References /> },
];

/** The page /piano-tuning-research/technical: the numbers behind the readable review, for who wants to check them. */
const TechnicalPage: React.FC = () => (
  <DocumentPage
    path={TECHNICAL.path}
    title="Technical review: inharmonicity, stretch and the calculation of piano tunings"
    intro={<>
      <p className="text-lg">We reviewed 26 publications on the stiffness of piano strings, stretched octaves, methods for calculating a tuning and listening tests.</p>
      <p>Two independent samples give nearly the same stiffness for strings from middle C to about B6. Bass strings differ far more between pianos: at F♯1 up to {timesBass} times among the eight instruments we measured. Tuners stretch the ends of the keyboard. In the one study we found where tuners also tuned a whole keyboard of tones without inharmonicity, nearly all of the stretch was gone. Three small listening tests, which can’t be combined, don’t settle how much stretch people prefer.</p>
      <p>This page has the formulas, tables and data.</p>
    </>}
    parts={PARTS}
  />
);

export default TechnicalPage;
