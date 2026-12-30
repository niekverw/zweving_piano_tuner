import React from 'react';
import { partial } from '../technical/theory';
import { key, mixture, PRESETS } from './data';

/** Stiffness of all strings in the drawing: about 80 times that of a middle string, so that the gaps can be seen. */
const B = 0.03;
const PARTIALS = 6;
/** From left to right in equal steps of pitch. */
const x = (f: number) => 7 + 28 * Math.log2(f / partial(1, B));
const at = (f: number) => `${x(f).toFixed(2)}%`;

/** The places where Normal matches one pair of partials: the three rows of the drawing. */
const ROWS = PRESETS.default.pair_anchors.filter((a) => a.slice(1).includes(1)).map(([midi, ...w]) => ({ midi, j: w.indexOf(1) + 1, name: mixture(w) }));
const WHERE = ['In the bass', 'Just below middle C', 'Toward the top'];

/** One octave: the partials of the lower note above, those of the upper note under them, and how far it was moved up. */
const Octave: React.FC<{ midi: number; j: number }> = ({ midi, j }) => {
  const ratio = partial(2 * j, B) / partial(j, B);
  const numbers = (n: number) => Array.from({ length: n }, (_, i) => i + 1);
  const pair = partial(2 * j, B), exact = 2 * partial(1, B), moved = ratio * partial(1, B);
  return (
    <svg role="img" width="100%" height={100} className="text-xs"
      aria-label={`Partial ${2 * j} of ${key(midi)} lines up with partial ${j} of ${key(midi + 12)}. In this drawing that makes the octave ${Math.round(1200 * Math.log2(ratio / 2))} hundredths of a semitone wider than exactly double.`}>
      <text x={0} y={32} className="fill-ink">{key(midi)}</text>
      <text x={0} y={54} className="fill-ink">{key(midi + 12)}</text>
      {numbers(PARTIALS).map((n) => (
        <g key={n}>
          <text x={at(partial(n, B))} y={12} textAnchor="middle" className={n === 2 * j ? 'fill-ink font-bold' : 'fill-ink-soft'}>{n}</text>
          {n !== 2 * j && <line x1={at(partial(n, B))} x2={at(partial(n, B))} y1={17} y2={36} className="stroke-ink-soft" strokeWidth={2} />}
        </g>
      ))}
      {numbers(PARTIALS / 2).map((n) => (
        <g key={n}>
          {n !== j && <line x1={at(ratio * partial(n, B))} x2={at(ratio * partial(n, B))} y1={40} y2={58} className="stroke-ink-soft" strokeWidth={2} />}
          <text x={at(ratio * partial(n, B))} y={73} textAnchor="middle" className={n === j ? 'fill-ink font-bold' : 'fill-ink-soft'}>{n}</text>
        </g>
      ))}
      <line x1={at(pair)} x2={at(pair)} y1={17} y2={58} className="stroke-logo" strokeWidth={5} />
      <line x1={at(exact)} x2={at(moved)} y1={88} y2={88} className="stroke-logo" strokeWidth={3} />
      <line x1={at(exact)} x2={at(exact)} y1={82} y2={94} className="stroke-logo" strokeWidth={2} />
    </svg>
  );
};

/** Why stiff strings ask for wide octaves, and which partials line up where. Drawn in percentages, so that the text keeps its size on a phone. */
const OctaveDrawing: React.FC = () => (
  <figure className="flex flex-col gap-4 py-3">
    <p className="text-sm text-ink-soft">Each upright line is a partial, with its number. The further right it is, the higher it sounds. The thick line is the pair that lines up. The bar at the bottom shows how much higher than exactly double the upper note had to be tuned.</p>
    {ROWS.map(({ midi, j, name }, i) => (
      <div key={midi} className="grid items-center gap-x-6 gap-y-2 border-t pt-3 sm:grid-cols-[2fr_3fr]">
        <p className="text-sm"><b className="block font-semibold">{WHERE[i]}: {name}</b>The {2 * j}{j === 1 ? 'nd' : 'th'} partial of {key(midi)} lines up with the {['1st', '2nd', '3rd'][j - 1]} of {key(midi + 12)}.{[' This octave is the widest of the three.', '', ' This octave is the narrowest of the three.'][i]}</p>
        <Octave midi={midi} j={j} />
      </div>
    ))}
    <figcaption className="text-sm text-ink-soft">In this drawing all strings are equally stiff. They’re about 80 times as stiff as a real string in the middle of a piano, because otherwise the differences would be too small to see.</figcaption>
  </figure>
);

export default OctaveDrawing;
