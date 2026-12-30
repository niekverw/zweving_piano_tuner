import React, { useEffect, useState } from 'react';
import { IconChevron } from '../../assets/icons';
import Dialog from '../../components/Dialog';
import { LineSample } from '../../components/LineSample';
import { getMethod, methodShortName } from '../../methods';
import { StretchPresets } from '../../shared/StretchPresets';
import { useAboutTarget } from './aboutTarget';
import { CurveChips } from './CurveChips';
import { curvesLine } from './curvesLine';
import { fmtCents } from './fmtCents';
import type { ComparePage } from './useComparePage';

/** On a phone: one button that says which curves there are, and opens their controls in a sheet. */
export const CurvesSheet: React.FC<{ page: ComparePage }> = ({ page }) => {
  const [open, setOpen] = useState(false);
  const { point, stretch, followed, followedCurve } = page;
  const close = () => { setOpen(false); point(null); };
  // An About link goes to the text under the chart.
  useEffect(() => useAboutTarget.subscribe((s) => { if (s.key) { setOpen(false); point(null); } }), [point]);

  const followedDrawn = followed !== null && page.visibleIds.includes(followed);
  const line = curvesLine(page.visibleIds, page.forward, followed);
  const named = line && ('picked' in line ? line.picked : 'one' in line ? line.one : null);
  const cents = line && 'picked' in line ? page.detail?.curves[line.picked]?.cents ?? null : null;

  return (
    <>
      <button type="button" className="btn flex min-h-12! min-w-0 flex-[1_1_18rem] justify-between py-0.5! text-left text-sm" aria-haspopup="dialog" onClick={() => setOpen(true)}>
        <span className="flex min-w-0 flex-1 flex-col">
          <span className="flex h-5 min-w-0 items-center gap-2">
            <b className="font-semibold">Curves</b>
            {named && <><LineSample method={getMethod(named)} ink={!!line && 'picked' in line} /><span className="truncate font-normal">{methodShortName(named).short}{cents !== null && ` ${fmtCents(cents)} ¢`}</span></>}
            {line && 'others' in line && <span className="truncate font-normal">{line.others} {followedDrawn ? 'others' : 'shown'}</span>}
          </span>
          {followedCurve && followedDrawn && (
            <span className="flex h-5 min-w-0 items-center gap-2">
              <LineSample method={getMethod(followed)} ink className="max-[339px]:hidden" />
              <span className="truncate font-normal">{followedCurve}</span>
            </span>
          )}
        </span>
        <IconChevron className="shrink-0 rotate-90" />
      </button>
      {open && (
        <Dialog title="Curves" closeButton onClose={close}>
          <div className="@container flex flex-col gap-3">
            {stretch && <StretchPresets presets={stretch.presets} value={stretch.current} onChange={stretch.select} evenBass={stretch.evenBass} onEvenBass={stretch.setEvenBass} disabled={page.busy} />}
            <CurveChips page={page} listed />
          </div>
        </Dialog>
      )}
    </>
  );
};
