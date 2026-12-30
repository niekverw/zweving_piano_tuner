import React from 'react';
import { partial as partialOf } from './technical/theory';

/** Stiffness (B) of both strings in the drawing: about 80 times that of a middle string, so that the gaps can be seen. */
const B = 0.03;
const partial = (n: number) => partialOf(n, B);

/** How far C5 is above C4, as a ratio, when its partial n lines up with C4's partial 2n. */
const matching = (n: number) => partial(2 * n) / partial(n);

const WIDTHS = [
  { ratio: 2, title: 'C5 exactly twice as high as C4', text: 'Its 1st and 2nd partials are both too low. Neither lines up, so you hear beats.' },
  { ratio: matching(1), title: 'C5 a little higher', text: 'Its 1st partial lines up with C4’s 2nd, so that pair sounds smooth. Its 2nd is still too low.' },
  { ratio: matching(2), title: 'C5 higher still', text: 'Its 2nd partial lines up with C4’s 4th, but now its 1st is too high.' },
];

/** Position from left to right: equal steps in pitch, as on the keyboard, so C5's partials move together. */
const x = (f: number) => `${(10 + 33.6 * Math.log2(f / partial(1))).toFixed(2)}%`;

/** C4's partials stand on the middle line and C5's hang from it: a pair that lines up is one straight line, a miss has a step in it. */
const Width: React.FC<{ ratio: number }> = ({ ratio }) => {
  const pairs = [1, 2].map((n) => {
    const upper = ratio * partial(n), lower = partial(2 * n), off = upper / lower - 1;
    const fits = Math.abs(off) < 1e-9;
    return { n, upper, lower, fits, word: fits ? 'lines up' : off < 0 ? 'too low' : 'too high' };
  });
  const label = pairs.map(({ n, fits, word }) => `C5’s partial ${n} ${fits ? 'lines up with' : `is ${word} for`} C4’s partial ${2 * n}`).join('; ');
  return (
    <svg role="img" aria-label={`${label}.`} width="100%" height={92} className="text-xs">
      <text x={0} y={32} className="fill-ink">C4</text>
      <text x={0} y={54} className="fill-ink">C5</text>
      {[1, 3].map((n) => <line key={n} x1={x(partial(n))} x2={x(partial(n))} y1={17} y2={37} className="stroke-ink-soft" strokeWidth={2} />)}
      {[1, 2, 3, 4].map((n) => <text key={n} x={x(partial(n))} y={12} textAnchor="middle" className="fill-ink-soft">{n}</text>)}
      {pairs.map(({ n, upper, lower, fits, word }) => (
        <g key={n} className="stroke-ink" strokeWidth={fits ? 5 : 2}>
          <line x1={x(lower)} x2={x(lower)} y1={17} y2={38} />
          <line x1={x(lower)} x2={x(upper)} y1={38} y2={38} strokeDasharray="2 2" />
          <line x1={x(upper)} x2={x(upper)} y1={38} y2={58} />
          <text x={x(upper)} y={72} textAnchor="middle" className="fill-ink-soft" stroke="none">{n}</text>
          <text x={x(upper)} y={88} textAnchor="middle" className="fill-ink" stroke="none">{fits ? `✓ ${word}` : word}</text>
        </g>
      ))}
    </svg>
  );
};

/** Why one octave can't suit every partial. Drawn in percentages, so that the text keeps its size on a phone. */
const PartialsDrawing: React.FC = () => (
  <figure className="flex flex-col gap-4 py-3">
    <p className="text-sm text-ink-soft">Each upright line is a partial with its number. Higher partials are further to the right. C4’s partials are above and C5’s are below. C4’s 1st and 3rd partials have no partner in C5.</p>
    {WIDTHS.map(({ ratio, title, text }) => (
      <div key={title} className="grid items-center gap-x-6 gap-y-2 border-t pt-3 sm:grid-cols-[2fr_3fr]">
        <p className="text-sm"><b className="block font-semibold">{title}</b>{text}</p>
        <Width ratio={ratio} />
      </div>
    ))}
    <figcaption className="text-sm text-ink-soft">The stiffness is exaggerated about 80 times. With real strings the gaps would be too small to see here.</figcaption>
  </figure>
);

export default PartialsDrawing;
