import React from 'react';
import { median } from '../technical/data';
import { Figure, InstrumentsLegend, instrumentLines, PAIR, type Look } from '../technical/figures';
import Plot, { Legend } from '../technical/Plot';
import { AGAINST, EXAMPLE, key, ofPiano } from './data';

const DOTS: Look = { name: 'Measured', as: 'dots', className: 'stroke-ink', width: 5 };
const B_LINE: Look = { name: 'Stiffness line', as: 'line', className: 'stroke-logo', width: 2.5 };

const line = ofPiano(EXAMPLE, 'B_line');
/** Where the line of the example goes up in one step: the key from which the strings are stiffer, and how many times. */
const steps = line.slice(1).map(([midi, B], i) => ({ midi, times: B / line[i][1] }));
export const STEP = steps.reduce((a, b) => (b.times > a.times ? b : a));

export const LineFigure: React.FC = () => (
  <Figure caption={`Each dot is the stiffness (B) of a usable note of a ${EXAMPLE}, and the line is drawn through the dots. A higher dot means a stiffer string. At each dotted rule the stiffness is ten times as high as at the one below it. At ${key(STEP.midi)} the line has a step. The type of string probably changes there (dashed line).`}>
    <Legend of={[DOTS, B_LINE]} />
    <Plot title={EXAMPLE} height={240} label={`Stiffness falls through the bass, jumps up at ${key(STEP.midi)} and rises toward the top. The line follows the dots.`}
      y={{ from: 1e-4, to: 5e-2, log: true, ticks: [1e-4, 1e-3, 1e-2], format: String }}
      mark={{ at: STEP.midi - 0.5, name: 'Another type of string?' }}
      series={[{ ...B_LINE, points: line }, { ...DOTS, points: ofPiano(EXAMPLE, 'B_measured') }]} />
  </Figure>
);

const STRETCHES: (Look & { column: 'mild' | 'normal' | 'wide' })[] = [
  { name: 'Mild', column: 'mild', as: 'line', className: 'stroke-ink', width: 1.5, dash: '3 3' },
  { name: 'Normal', column: 'normal', as: 'line', className: 'stroke-logo', width: 3 },
  { name: 'Wide', column: 'wide', as: 'line', className: 'stroke-ink', width: 2, dash: '10 4' },
];
const normal = new Map(ofPiano(EXAMPLE, 'normal'));
const evenMinusNormal = ofPiano(EXAMPLE, 'normal_even_bass').map(([midi, cents]): [number, number] => [midi, cents - normal.get(midi)!]);
export const EVEN_MOST = Math.max(...evenMinusNormal.map(([, d]) => Math.abs(d)));

export const StretchesFigure: React.FC = () => (
  <Figure caption={`The curves of the ${EXAMPLE}. They show how many cents (hundredths of a semitone) each note is above or below equal temperament, the plain scale without stretch. The graph of Even bass, which is explained below, is drawn larger.`}>
    <div className={PAIR}>
      <div className="flex min-w-0 flex-col gap-3">
        <Plot title="The three stretches" height={260} y={{ from: -65, to: 30, ticks: [-60, -40, -20, 0, 20] }}
          label="All three curves are below zero in the bass and above zero at the top. Mild is closest to zero and Wide is farthest from it. They differ most in the lowest octave."
          series={STRETCHES.map((s) => ({ ...s, points: ofPiano(EXAMPLE, s.column) }))} />
        <Legend of={STRETCHES} />
      </div>
      <Plot title="What Even bass changes in Normal" height={260} y={{ from: -3, to: 3, ticks: [-2, -1, 0, 1, 2] }}
        label="Even bass changes only the keys around the places one and two octaves below the step."
        series={[{ as: 'line', className: 'stroke-logo', width: 2.5, points: evenMinusNormal }]} />
    </div>
  </Figure>
);

export const EveryPianoFigure: React.FC = () => (
  <Figure caption="In cents from equal temperament. The four grands are two Steinways, a Bösendorfer and a Yamaha.">
    <InstrumentsLegend />
    <Plot title="Eight pianos, all with Normal" height={320} y={{ from: -65, to: 30, ticks: [-60, -40, -20, 0, 20] }}
      label="Eight curves that lie almost on top of each other from A3 to C7. In the bass they fan out: the Yamaha CP70 goes down furthest, then the spinet and the Kawai upright, and the grands and the sampled piano stay closest to zero."
      series={instrumentLines((name) => ofPiano(name, 'normal'))} />
  </Figure>
);

const COMPARED = STRETCHES.filter(({ column }) => column !== 'mild');
const RECORDED: Look = { name: 'The piano as recorded', as: 'dots', className: 'stroke-ink', width: 4 };

export const RecordedFigure: React.FC = () => (
  <Figure caption="Each dot is a note as it was recorded, in cents from equal temperament. The lines are the curves calculated from the same recordings.">
    <Legend of={[RECORDED, ...COMPARED]} />
    <div className={PAIR}>
      {AGAINST.map(({ name, off }) => {
        const at = new Map(ofPiano(name, 'normal'));
        const bass = median(off.filter(([midi]) => midi < 36).map(([, d]) => d));
        return (
          <Plot key={name} title={name} height={240} y={{ from: -50, to: 25, ticks: [-40, -20, 0, 20] }}
            label={`${name}: in the lowest octave and a half the notes lie typically ${Math.abs(bass).toFixed(0)} cents ${bass < 0 ? 'below' : 'above'} Normal. Wide is lower than Normal there. In the middle the notes follow both.`}
            series={[...COMPARED.map((s) => ({ ...s, points: ofPiano(name, s.column) })), { ...RECORDED, points: off.map(([midi, d]): [number, number] => [midi, at.get(midi)! + d]) }]} />
        );
      })}
    </div>
  </Figure>
);
