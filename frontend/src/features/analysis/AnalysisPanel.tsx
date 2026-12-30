import React from 'react';
import { aboutList } from '../../methods';
import { AboutMethods } from './AboutMethods';
import { AgainstCurve, ChartPanel } from './ChartPanel';
import { usePhone } from '../../shared/usePhone';
import { NoteField } from './NoteField';
import { useComparePage } from './useComparePage';

/** The Compare page. It only arranges its parts, by its own width; what they show and do is in `useComparePage`. */
const AnalysisPanel: React.FC = () => {
  const page = useComparePage();
  const phone = usePhone();
  if (!page.piano) return null;
  return (
    <div className="@container flex flex-col min-w-0" onKeyDown={(e) => { if (e.key === 'Escape') page.pick(null); }}>
      <ChartPanel page={page} />
      {page.hasCurves && <NoteField detail={page.detail} followed={page.followed} graph={page.graph} verdict={page.verdict} overtones={page.overtones.find((n) => n.note === page.selectedMidi)} differences={page.differences && (page.differences.find((n) => n.note === page.selectedMidi)?.differences ?? [])} />}
      {page.hasCurves && phone && page.graph === 'tune' && <div className="px-(--size-gutter) pt-2"><AgainstCurve page={page} /></div>}
      <section aria-labelledby="about-title" className="flex flex-col gap-2 min-w-0 px-(--size-gutter) py-6">
        <h2 id="about-title">About the methods</h2>
        <AboutMethods methods={aboutList()} followed={page.followed} stretch={page.stretch} />
      </section>
    </div>
  );
};

export default AnalysisPanel;
