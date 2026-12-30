import type { DocumentPart } from '../../components/DocumentPage';
import { REPOSITORY } from '../../shared/documents';
import { LINK } from './technical/references';

/** How to cite us, on the pages with our own work. The README and CITATION.cff say the same. */
export const CITE_PART: DocumentPart = { id: 'cite', title: 'Cite or star this work', body: (
  <>
    <p>If you use the research, the data or the code, please cite it:</p>
    <p className="border-l-3 pl-4 wrap-anywhere">Verweij, N. (2026). <i>Zweving: piano tuning curves from string stiffness</i>. {REPOSITORY}</p>
    <p>Did you use one of the published methods? Then please cite its paper too. And if Zweving helped you, a <a href={REPOSITORY} className={LINK}>star on GitHub</a> helps others find it.</p>
  </>
) };
