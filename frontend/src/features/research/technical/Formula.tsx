import React from 'react';

/** MathML, which every current browser draws and reads aloud by itself. Short pieces, so that a formula can be read here too. */
const i = (s: string) => `<mi>${s}</mi>`;
const n = (s: string | number) => `<mn>${s}</mn>`;
const o = (s: string) => `<mo>${s}</mo>`;
const row = (...parts: string[]) => `<mrow>${parts.join('')}</mrow>`;
const sub = (a: string, b: string) => `<msub>${a}${b}</msub>`;
const square = (a: string) => `<msup>${a}${n(2)}</msup>`;
const over = (a: string, b: string) => `<mfrac>${a}${b}</mfrac>`;
const root = (a: string) => `<msqrt>${a}</msqrt>`;
const log2 = (a: string) => row(sub('<mi>log</mi>', n(2)), o('('), a, o(')'));

const f0 = sub(i('f'), n(0)), f1 = sub(i('f'), n(1)), fn = sub(i('f'), i('n'));
const prime = (a: string) => `<mrow>${i(a)}<mo lspace="0" rspace="0">′</mo></mrow>`;
const B_ = (m: string) => row(i('B'), o('('), m, o(')'));
const power = (a: string) => `<msup>${i('e')}${a}</msup>`;
const m = i('m'), fromC4 = row(o('('), m, o('−'), n(60), o(')'));
const at = (name: string, where: string) => row(i(name), o('('), where, o(')'));
const up = (k: number) => row(m, o('+'), n(k)), down = (k: number) => row(m, o('−'), n(k));
const BL = sub(i('B'), i('L')), BU = sub(i('B'), i('U'));
const times = o('&#x2062;'); // invisible

const FORMULAS = {
  partials: row(fn, o('='), i('n'), times, f0, times, root(row(n(1), o('+'), i('B'), times, square(i('n'))))),
  first: row(n(1200), times, log2(over(f1, f0)), o('='), n(600), times, log2(row(n(1), o('+'), i('B')))),
  young: row(i('δ'), o('='), n(600), times, log2(row(n(1), o('+'), i('B'), times, square(i('n')))), o('≈'), n('865.6'), times, i('B'), times, square(i('n')), o('='), i('b'), times, square(i('n'))),
  match: row(n(2), i('j'), times, sub(i('f'), row(n(0), o(','), i('L'))), times, root(row(n(1), o('+'), n(4), times, square(i('j')), times, BL)), o('='), i('j'), times, sub(i('f'), row(n(0), o(','), i('U'))), times, root(row(n(1), o('+'), square(i('j')), times, BU))),
  widening: row(i('s'), o('='), n(600), times, sub('<mi>log</mi>', n(2)), over(row(n(1), o('+'), n(4), times, square(i('j')), times, BL), row(n(1), o('+'), square(i('j')), times, BU)), o('≈'), n(2597), times, square(i('j')), times, i('B')),
  beat: row(sub(i('f'), i('beat')), o('='), o('|'), i('p'), times, sub(i('f'), row(n(0), o(','), i('L'))), times, root(row(n(1), o('+'), square(i('p')), times, BL)), o('−'), i('q'), times, sub(i('f'), row(n(0), o(','), i('U'))), times, root(row(n(1), o('+'), square(i('q')), times, BU)), o('|')),
  line: row(B_(m), o('='), power(row(i('a'), fromC4, o('+'), i('c'))), o('+'), power(row(prime('a'), fromC4, o('+'), prime('c')))),
  octave: row(at('D', m), o('='), n(600), times, `<munder>${o('∑')}${i('j')}</munder>`, sub(i('w'), i('j')), o('('), m, o(')'), times, sub('<mi>log</mi>', n(2)), over(row(n(1), o('+'), n(4), times, square(i('j')), times, B_(m)), row(n(1), o('+'), square(i('j')), times, B_(up(12))))),
  below: row(at('d', m), o('='), at('d', up(12)), o('−'), at('D', m)),
  above: row(at('d', m), o('='), at('d', down(12)), o('+'), at('D', down(12))),
  top: row(at('d', m), o('='), o('('), n(1), o('−'), i('g'), o(')'), o('['), at('d', down(12)), o('+'), at('D', down(12)), o(']'), o('+'), i('g'), o('['), at('d', down(24)), o('+'), n(600), times, sub('<mi>log</mi>', n(2)), over(row(n(1), o('+'), n(16), times, B_(down(24))), row(n(1), o('+'), B_(m))), o(']')),
  pitch: row(sub(i('f'), n(0)), o('('), m, o(')'), o('='), n(440), o('⋅'), `<msup>${n(2)}${row(o('('), m, o('−'), n(69), o(')'), o('/'), n(12), o('+'), at('d', m), o('/'), n(1200))}</msup>`),
};

/** A formula on a line of its own; a long one scrolls inside itself. */
const Formula: React.FC<{ of: keyof typeof FORMULAS }> = ({ of }) => (
  <div className="overflow-x-auto py-2 text-lg" dangerouslySetInnerHTML={{ __html: `<math display="block">${FORMULAS[of]}</math>` }} />
);

export default Formula;
