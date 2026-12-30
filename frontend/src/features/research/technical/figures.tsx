import React from 'react';
import { GRANDS, listening, points, stiffness, stretch } from './data';
import Plot, { Legend, type Series } from './Plot';

export const PAIR = 'grid gap-x-6 gap-y-5 sm:grid-cols-2';
export const Figure: React.FC<{ caption: React.ReactNode; children: React.ReactNode }> = ({ caption, children }) => (
  <figure className="flex min-w-0 flex-col gap-4 py-3">
    {children}
    <figcaption className="text-sm text-ink-soft">{caption}</figcaption>
  </figure>
);

export type Look = Omit<Series, 'points'> & { name: string };

/** Our eight instruments in one graph: the grands look alike, each of the others has a line of its own. */
const LINES: (Look & { of: string[] })[] = [
  { name: 'Yamaha CP70', of: ['Yamaha CP70'], as: 'line', className: 'stroke-logo', width: 3 },
  { name: 'Henry F. Miller spinet', of: ['Henry F. Miller spinet'], as: 'line', className: 'stroke-logo', width: 2.5, dash: '10 4' },
  { name: 'Kawai K18 upright', of: ['Kawai K18 upright'], as: 'line', className: 'stroke-logo', width: 2.5, dash: '2 4' },
  { name: 'Sampled piano', of: ['Sampled piano'], as: 'line', className: 'stroke-ink', width: 2.5, dash: '2 4' },
  { name: 'Four grands', of: GRANDS, as: 'line', className: 'stroke-ink', width: 1.5 },
];
export const InstrumentsLegend: React.FC<{ more?: Look[] }> = ({ more = [] }) => <Legend of={[...LINES, ...more]} />;
/** One line per instrument; `pointsOf` gives the values of one. */
export const instrumentLines = (pointsOf: (name: string) => Series['points']): Series[] =>
  LINES.flatMap(({ of, ...look }) => of.map((name) => ({ ...look, points: pointsOf(name) })));

const PUBLISHED: (Look & { source: string })[] = [
  { name: 'Young 1952', source: 'Young 1952', as: 'line', className: 'stroke-curve', width: 5 },
  { name: 'Rigaud 2013', source: 'Rigaud 2013', as: 'line', className: 'stroke-curve', width: 5, dash: '3 3' },
];

export const StiffnessFigure: React.FC = () => {
  const line = (source: string) => points(stiffness.filter((r) => r.source === source), 'B_line');
  return (
    <Figure caption="Figure 1. Stiffness B over the keyboard, on a logarithmic scale: higher is stiffer. The lines of our eight instruments are fitted to our own measurements; the values per note are in the file under Table 3, which also tells the four grands apart. Two lines have a step, where the measured stiffness jumps. The wide lines of Young and of Rigaud and others are calculated from their printed formulas and start at middle C.">
      <InstrumentsLegend more={PUBLISHED} />
      <Plot title="Our eight instruments and two published lines" height={400}
        label="Eight lines, lowest around the low middle. From A4 up they run close together and close to the lines of Young and Rigaud. In the bass they fan out: the Yamaha CP70 is highest, then the spinet and the Kawai upright, and the grands and the sampled piano are lowest."
        y={{ from: 3e-5, to: 5e-2, log: true, ticks: [1e-4, 1e-3, 1e-2], format: String }}
        series={[...PUBLISHED.map((look) => ({ ...look, points: line(look.source) })), ...instrumentLines(line)]} />
    </Figure>
  );
};

const AVERAGE: Look = { name: 'Railsback’s average', as: 'line', className: 'stroke-ink', width: 2.5 };
const TUNERS: Look = { name: 'Jaatinen: 11 tuners, average', as: 'line', className: 'stroke-logo', width: 2.5, dash: '8 4' };
const SINGLE = [
  { source: 'Giordano 2015: one tuner, Steinway M', look: { name: 'Steinway M (Giordano)', as: 'dots', className: 'stroke-logo', width: 7 } },
  { source: 'Szwajcowski and Pilch 2020: one tuner, Kawai K18', look: { name: 'Kawai K18 upright (Szwajcowski)', as: 'line', className: 'stroke-ink', width: 1.5, dash: '3 3' } },
] satisfies { source: string; look: Look }[];

export const StretchFigure: React.FC = () => {
  const of = (source: string) => points(stretch.filter((r) => r.source === source), 'cents');
  const average = { ...AVERAGE, points: of('Railsback\'s average (16 grands)') };
  const y = { from: -60, to: 45, ticks: [-40, -20, 0, 20, 40] };
  return (
    <Figure caption="Figure 2. Tunings as deviations of the sounding first partial from equal temperament, in cents, with A4 at 0. Railsback’s average: our reading of all 87 values in Schuck and Young’s Fig. 11b, within about 1 cent. Jaatinen and Pätynen: read from their Fig. 5, within about 0.5 cent of the drawn line, which is not at 0 on A4. Giordano: measured from his Fig. 4. Szwajcowski and Pilch: read from their Fig. 6, within about 1 cent, every third key.">
      <div className={PAIR}>
        <div className="flex min-w-0 flex-col gap-3">
          <Plot title="Averages" height={280} y={y} label="Both averages fall in the bass and rise in the treble. Railsback’s reaches about 34 cents below at A0 and 37 above at B7. The tuners of Jaatinen stop at 17 below and about 25 above at A7."
            series={[average, { ...TUNERS, points: of('Jaatinen and Pätynen 2022: 11 tuners') }]} />
          <Legend of={[AVERAGE, TUNERS]} />
        </div>
        <div className="flex min-w-0 flex-col gap-3">
          <Plot title="Single pianos" height={280} y={y} label="Two single tunings scatter around Railsback’s average, most of all in the bass: about 55 cents below at A0 on both."
            series={[{ ...average, width: 1.5 }, ...SINGLE.map(({ source, look }) => ({ ...look, points: of(source) }))]} />
          <Legend of={[{ ...AVERAGE, width: 1.5 }, ...SINGLE.map((s) => s.look)]} />
        </div>
      </div>
    </Figure>
  );
};

const ROW = 44;
const PANELS = [
  { study: 'Martin and Ward 1961', title: 'Martin and Ward: % of votes for the first of two', middle: true },
  { study: 'Shah and Välimäki 2020', title: 'Shah and Välimäki: score, high octaves', middle: false },
  { study: 'Szwajcowski and Pilch 2020', title: 'Szwajcowski and Pilch: score, playing', middle: false },
];

export const ListeningFigure: React.FC = () => (
  <Figure caption="Figure 3. Three listening tests, each with its own question and scale from 0 to 100: don’t compare a number in one panel with a number in another. Bars are 95% intervals. Those of Shah and Välimäki are published, the others are ours: a t interval for Szwajcowski and Pilch, and for Martin and Ward a Wilson interval as if every vote were independent, which makes it too narrow. Autocorrelation tunes each note by its own pitch, taken from the whole sound; above the fourth octave it’s the same as no stretch.">
    <div className="flex flex-col gap-6">
      {PANELS.map(({ study, title, middle }) => {
        const rows = listening.filter((r) => r.study === study);
        return (
          <div key={study} className="flex min-w-0 flex-col gap-1">
            <p className="text-sm font-medium">{title}</p>
            <svg role="img" width="100%" height={rows.length * ROW + 22} className="text-xs"
              aria-label={rows.map((r) => `${r.condition}: ${r.score}, from ${r.low_95} to ${r.high_95}`).join('. ')}>
              {[0, 25, 50, 75, 100].map((v) => (
                <g key={v}>
                  <line x1={`${v}%`} x2={`${v}%`} y1={0} y2={rows.length * ROW} className={middle && v === 50 ? 'stroke-ink-soft' : 'stroke-grid'} strokeWidth={1} strokeDasharray={middle && v === 50 ? undefined : '1 4'} />
                  <text x={`${v}%`} y={rows.length * ROW + 16} textAnchor={v === 0 ? 'start' : v === 100 ? 'end' : 'middle'} className="fill-ink-soft">{v}</text>
                </g>
              ))}
              {rows.map((r, i) => (
                <g key={r.condition}>
                  <text x={0} y={i * ROW + 14} className="fill-ink stroke-page" strokeWidth={5} paintOrder="stroke">{r.condition}</text>
                  <line x1={`${r.low_95}%`} x2={`${r.high_95}%`} y1={i * ROW + 28} y2={i * ROW + 28} className="stroke-curve" strokeWidth={4} />
                  <circle cx={`${r.score}%`} cy={i * ROW + 28} r={6} className="fill-logo" />
                </g>
              ))}
            </svg>
          </div>
        );
      })}
    </div>
  </Figure>
);
