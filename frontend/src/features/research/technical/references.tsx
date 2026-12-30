import React from 'react';
import { SOURCES, type Source, type SourceId } from '../sources';

export const LINK = 'underline underline-offset-4';

/** What we read, where "read in full" would say too much. */
const READ: Partial<Record<SourceId, string>> = {
  gracia: 'Preprint read in full; proofs not checked.',
  hinrichsen: 'Preprint read in full; of the printed version, only the passages we cite.',
  plomp: 'Read in full, except the historical part, which we skimmed.',
  rigaud: 'Read in full, without the supplement.',
};

const doi = (id: string) => `https://doi.org/${id}`;

/** Relevant, but not a basis for anything on the page. */
const NOT_READ: Source[] = [
  { who: 'Conklin', year: 1999, title: 'Generation of partials due to nonlinear mixing in a stringed instrument', where: 'Journal of the Acoustical Society of America 105, 536–545', href: doi('10.1121/1.424589'), read: 'Abstract only.' },
  { who: 'Dixon, Mauch and Tidhar', year: 2012, title: 'Estimation of harpsichord inharmonicity and temperament from musical recordings', where: 'Journal of the Acoustical Society of America 131(1), 878–887', href: doi('10.1121/1.3651238'), read: 'Abstract only.' },
  { who: 'Hahn and Röbel', year: 2013, title: 'Joint f0 and inharmonicity estimation using second order optimization', where: 'Sound and Music Computing Conference', href: doi('10.5281/zenodo.850293'), read: 'Read in part.' },
  { who: 'Henderson and Schettler', year: 2022, title: 'How to tune a stiff sawtooth', where: 'Bridges 2022, 363–366', href: 'https://archive.bridgesmathart.org/2022/bridges2022-363.pdf', read: 'Summary only.' },
  { who: 'Hubbard', year: 2021, title: 'The Pythagorean comma and preference for a stretched octave', where: 'Psychology of Music', href: doi('10.1177/03057356211008959'), read: 'Abstract only.' },
  { who: 'Jaatinen, Pätynen and Lokki', year: 2021, title: 'Uncertainty in tuning evaluation with low-register complex tones of orchestra instruments', where: 'Acta Acustica 5, 49', href: doi('10.1051/aacus/2021045'), read: 'Abstract only.' },
  { who: 'Rasch and Heetvelt', year: 1985, title: 'String inharmonicity and piano tuning', where: 'Music Perception 3(2), 171–189', href: doi('10.2307/40285331'), read: 'Abstract only.' },
];

const IDS = Object.keys(SOURCES) as SourceId[];
const isSource = (id: string): id is SourceId => id in SOURCES;

/** Numbers that jump to the reference list, as [3, 12]. */
export const Cite: React.FC<{ to: SourceId | SourceId[] }> = ({ to }) => (
  <span className="whitespace-nowrap"> [{[to].flat().map((id, i) => (
    <React.Fragment key={id}>{i > 0 && ', '}<a href={`#source-${id}`} aria-label={`Reference ${IDS.indexOf(id) + 1}: ${SOURCES[id].who} ${SOURCES[id].year}`} className={LINK}>{IDS.indexOf(id) + 1}</a></React.Fragment>
  ))}]</span>
);

/** The ids in a cell of studies.csv, checked. */
export function sourceIds(cell: string): SourceId[] {
  return cell.split(' ').map((id) => {
    if (!isSource(id)) throw new Error(`studies.csv: no source ${id}`);
    return id;
  });
}

const Item: React.FC<{ of: Source; id?: string; read: string }> = ({ of: { who, year, title, where, href }, id, read }) => (
  <li id={id} className="scroll-mt-4 rounded-control wrap-anywhere target:bg-wash">
    {who} ({year}). <a href={href} className={LINK}>{title}</a>. {where}. <span className="text-ink-soft">{read}</span>
  </li>
);

export const References: React.FC = () => (
  <>
    <ol className="flex list-decimal flex-col gap-3 pl-8">
      {IDS.map((id) => <Item key={id} id={`source-${id}`} of={SOURCES[id]} read={READ[id] ?? (SOURCES[id] as Source).read ?? 'Read in full.'} />)}
    </ol>
    <h3 className="pt-3">Found, but not read in full</h3>
    <p>We used none of these as evidence. The list isn’t complete: our <a href="https://github.com/niekverw/zweving_piano_tuner/blob/main/docs/literature/missing-papers.md" className={LINK}>notes on GitHub</a> name more.</p>
    <ul className="flex flex-col gap-3">
      {NOT_READ.map((s) => <Item key={s.href} of={s} read={s.read ?? ''} />)}
    </ul>
  </>
);
