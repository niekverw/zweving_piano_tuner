/**
 * The sources of the review. `read` is said only when we didn't read the whole paper; docs/literature has the details.
 * The text may claim no more than what we read.
 */
export interface Source { who: string; year: number; title: string; where: string; href: string; read?: string }

const doi = (id: string) => `https://doi.org/${id}`;
const JASA = 'Journal of the Acoustical Society of America';
const PART = 'We read part of it.';

export const SOURCES = {
  capleton: { who: 'Capleton', year: 2004, title: 'False beats in coupled piano string unisons', where: `${JASA} 115(2), 885–892`, href: doi('10.1121/1.1636461') },
  fletcher: { who: 'Fletcher', year: 1964, title: 'Normal vibration frequencies of a stiff piano string', where: `${JASA} 36(1), 203–209`, href: 'https://physics.byu.edu/docs/publication/1501' },
  giordano: { who: 'Giordano', year: 2015, title: 'Explaining the Railsback stretch in terms of the inharmonicity of piano tones and sensory dissonance', where: `${JASA} 138(4), 2359–2366`, href: doi('10.1121/1.4931439') },
  gracia: { who: 'Gràcia and Sanz-Perela', year: 2016, title: 'The wave equation for stiff strings and piano tuning', where: 'Reports@SCM, preprint on arXiv', href: 'https://arxiv.org/abs/1603.05516' },
  hinrichsen: { who: 'Hinrichsen', year: 2012, title: 'Entropy-based tuning of musical instruments', where: 'Revista Brasileira de Ensino de Física 34(2), preprint on arXiv', href: 'https://arxiv.org/abs/1203.5101' },
  hodgkinson: { who: 'Hodgkinson, Wang, Timoney and Lazzarini', year: 2009, title: 'Handling inharmonic series with median-adjustive trajectories', where: 'Conference on Digital Audio Effects (DAFx-09)', href: 'https://mural.maynoothuniversity.ie/id/eprint/2338/' },
  jaatinen2019: { who: 'Jaatinen, Pätynen and Alho', year: 2019, title: 'Octave stretching phenomenon with complex tones of orchestral instruments', where: `${JASA} 146(5), 3203–3214`, href: 'https://acris.aalto.fi/ws/portalfiles/portal/39079743/Jaatinen_Octave.1.5131244.pdf' },
  jaatinen2022: { who: 'Jaatinen and Pätynen', year: 2022, title: 'Effect of inharmonicity on pitch perception and subjective tuning of piano tones', where: `${JASA} 152(2), 1146–1157`, href: 'https://acris.aalto.fi/ws/portalfiles/portal/98111997/Effect_of_inharmonicity_on_pitch_perception_and_subjective_tuning_of_piano_tones.pdf' },
  kirk: { who: 'Kirk', year: 1959, title: 'Tuning preferences for piano unison groups', where: `${JASA} 31(12), 1644–1648`, href: doi('10.1121/1.1907673') },
  lattard: { who: 'Lattard', year: 1993, title: 'Influence of inharmonicity on the tuning of a piano: measurements and mathematical simulation', where: `${JASA} 94(1), 46–53`, href: doi('10.1121/1.407059') },
  madsen: { who: 'Madsen and Oxenham', year: 2024, title: 'Mistuning perception in music is asymmetric and relies on both beats and inharmonicity', where: 'Communications Psychology 2, 91', href: doi('10.1038/s44271-024-00141-1') },
  martin: { who: 'Martin and Ward', year: 1961, title: 'Subjective evaluation of musical scale temperament in pianos', where: `${JASA} 33(5), 582–585`, href: doi('10.1121/1.1908730') },
  plomp: { who: 'Plomp and Levelt', year: 1965, title: 'Tonal consonance and critical bandwidth', where: `${JASA} 38(4), 548–560`, href: doi('10.1121/1.1909741') },
  railsback: { who: 'Railsback', year: 1938, title: 'Scale temperament as applied to piano tuning', where: `${JASA} 9(3), 274`, href: doi('10.1121/1.1902056'), read: 'Published as a one-page summary only.' },
  railsbackStudy: { who: 'Railsback', year: 1938, title: 'A study of the tuning of pianos', where: `${JASA} 10, 86`, href: doi('10.1121/1.1902080'), read: 'Published as a short summary only.' },
  rauhala: { who: 'Rauhala, Lehtonen and Välimäki', year: 2007, title: 'Fast automatic inharmonicity estimation algorithm', where: `${JASA} 121(5), EL184–EL189`, href: doi('10.1121/1.2719043') },
  rigaud: { who: 'Rigaud, David and Daudet', year: 2013, title: 'A parametric model and estimation techniques for the inharmonicity and tuning of the piano', where: `${JASA} 133(5), 3107–3118`, href: doi('10.1121/1.4799806') },
  schuck: { who: 'Schuck and Young', year: 1943, title: 'Observations on the vibrations of piano strings', where: `${JASA} 15(1), 1–11`, href: doi('10.1121/1.1916221') },
  shah: { who: 'Shah and Välimäki', year: 2020, title: 'Automatic tuning of high piano tones', where: 'Applied Sciences 10(6), 1983', href: doi('10.3390/app10061983') },
  szwajcowski: { who: 'Szwajcowski and Pilch', year: 2020, title: 'Optimization of piano tuning by means of spectral entropy minimization', where: 'Applied Acoustics 166, 107359', href: doi('10.1016/j.apacoust.2020.107359') },
  thesis: { who: 'Tuovinen', year: 2019, title: 'Signal processing in a semi-automatic piano tuning system', where: 'Master’s thesis, Aalto University', href: 'https://aaltodoc.aalto.fi/items/c89ddbc0-6b79-46ad-953f-15305420acf4' },
  tuovinen: { who: 'Tuovinen, Hu and Välimäki', year: 2019, title: 'Toward automatic tuning of the piano', where: 'Sound and Music Computing Conference', href: doi('10.5281/zenodo.3249293') },
  weinreich1977: { who: 'Weinreich', year: 1977, title: 'Coupled piano strings', where: `${JASA} 62(6), 1474–1484`, href: doi('10.1121/1.381677') },
  weinreich: { who: 'Weinreich', year: 1990, title: 'The coupled motion of piano strings', where: 'Five lectures on the acoustics of the piano, Royal Swedish Academy of Music', href: 'https://www.speech.kth.se/music/5_lectures/weinreic/weinreic.html' },
  young1949: { who: 'Young', year: 1949, title: 'Influence of humidity on the tuning of a piano', where: `${JASA} 21(6), 580–585`, href: doi('10.1121/1.1906552') },
  young1952: { who: 'Young', year: 1952, title: 'Inharmonicity of plain wire piano strings', where: `${JASA} 24(3), 267–273`, href: doi('10.1121/1.1906888') },
} satisfies Record<string, Source>;

export type SourceId = keyof typeof SOURCES;

/** From tool makers: how it's done, not proof that it's better. */
export const PRACTICE = {
  sanderson: { who: 'Sanderson', year: 1994, title: 'Method and apparatus for tuning musical instruments', where: 'US patent 5,285,711', href: 'https://patents.google.com/patent/US5285711A/en', read: PART },
  carpenter: { who: 'Carpenter', year: 2003, title: 'Electronic tuning system and methods of using same', where: 'US patent 6,613,971', href: 'https://patents.google.com/patent/US6613971B1/en', read: PART },
  cybertuner: { who: 'Reyburn CyberTuner', year: 2018, title: 'Getting started with Reyburn CyberTuner for Apple iOS', where: 'Manual by the maker', href: 'https://static1.squarespace.com/static/656cd0a09c4a00688be7c681/t/656de9ced2cc80237aea3187/1701702097028/iRCT+Getting+Started+Manual+v7.8.x.pdf', read: PART },
} satisfies Record<string, Source>;

export type PracticeId = keyof typeof PRACTICE;
