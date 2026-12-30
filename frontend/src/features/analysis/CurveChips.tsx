import React from 'react';
import { IconChevron } from '../../assets/icons';
import { LineSample } from '../../components/LineSample';
import OutLink from '../../components/OutLink';
import { OutOfDate } from '../../components/OutOfDate';
import Popover from '../../components/Popover';
import Tick from '../../components/Tick';
import { getMethod, isResearch, methodName, methodShortName, methods, OTHER_HEADING, REFERENCE_ID } from '../../methods';
import { CURVE } from '../../shared/documents';
import { ET_ID } from '../../shared/targetChoice';
import { AboutLink } from './AboutLink';
import { variantDash } from './chartMath';
import { chipGroups } from './chipGroups';
import { fmtCents } from './fmtCents';
import type { ComparePage } from './useComparePage';

const UsedForTuning = () => <span className="text-sm font-normal text-ink-soft whitespace-nowrap">Used for tuning</span>;

/** What the meter on Tune uses: words at that curve, a button at every other one that can be tuned to. */
const ForTuning: React.FC<{ page: ComparePage; id: string }> = ({ page, id }) => {
  if (id === page.followed) return <UsedForTuning />;
  if (!page.canTuneTo(id)) return null;
  return <button type="button" className="btn shrink-0" aria-label={`Use for tuning: ${methodName(id)}`} onClick={() => page.tuneTo(id)}>Use for tuning</button>;
};

/**
 * The box that draws or hides one curve, with its line and name. Pointing at it or focusing it brings the curve forward.
 * `listed`: what Tune uses is said under the name, where the row has room for it, so that choosing another curve moves nothing.
 */
const Toggle: React.FC<{ page: ComparePage; id: string; label: string; listed?: boolean }> = ({ page, id, label, listed }) => {
  const m = getMethod(id);
  const on = page.visibleIds.includes(id);
  const forward = id === page.forward;
  return (
    <Tick
      on={on}
      className="min-w-0"
      disabled={!page.availableIds.includes(id)}
      title={m && isResearch(m) ? `${methodName(id)}. A research-only method: ${m.tag}.` : methodName(id)}
      // A finger cannot point: the curve it switches on comes forward until another one does.
      onClick={(e) => page.toggle(id, (e.nativeEvent as PointerEvent).pointerType === 'touch')}
      onMouseEnter={() => page.point(id)}
      onMouseLeave={() => page.point(null)}
      onFocus={() => page.point(id)}
      onBlur={() => page.point(null)}
    >
      <LineSample method={m} ink={id === page.followed || forward} />
      <span className="flex flex-col items-start leading-tight">
        <span className={`text-left @max-[40rem]:whitespace-normal ${id === page.followed ? 'font-bold' : ''} ${forward ? 'underline underline-offset-4' : ''}`}>{label}</span>
        {listed && id === page.followed && <UsedForTuning />}
      </span>
    </Tick>
  );
};

/** How a method without a finished, current curve stands, with the button that calculates it alone. */
const State: React.FC<{ page: ComparePage; id: string }> = ({ page, id }) => {
  const { text, action } = page.stateOf(id);
  return (
    <>
      {text}
      {action && <button type="button" className="btn shrink-0" aria-label={`${action}: ${methodName(id)}`} disabled={page.busy} onClick={() => page.calculate(id)}>{action}</button>}
    </>
  );
};

/** Everything about one curve: what it is, how it stands, what it says at the selected note, and tuning by it. */
const CurveInfo: React.FC<{ page: ComparePage; id: string }> = ({ page, id }) => {
  const { stretch, detail } = page;
  const m = getMethod(id);
  const { text } = page.stateOf(id);
  const at = detail?.curves[id];
  return (
    <Popover label={`About ${methodShortName(id).short}`} onOpenChange={(open) => page.point(open ? id : null)}>
      <h3>{page.labels[id] ?? methodName(id)}</h3>
      <p className="text-sm">{m?.recommended && <b>Recommended. </b>}{m && isResearch(m) && <b>For research. </b>}{m?.about.aim} <AboutLink id={id} name={methodShortName(id).short} />{m?.about.origin === 'ours' && <> <OutLink href={CURVE.path}>How it works</OutLink></>}</p>
      {(text || page.drawn[id]?.out_of_date) && (
        <p className="flex flex-wrap items-center gap-2 text-sm">
          <OutOfDate value={page.drawn[id]?.out_of_date} /><State page={page} id={id} />
        </p>
      )}
      {detail && at && (
        <div className="border-t pt-3">
          <p><b>{detail.name}</b> {at.cents === null ? 'no value' : <><b>{fmtCents(at.cents)} ¢</b> <span className="text-ink-soft">{at.hz!.toFixed(1)} Hz</span></>}</p>
          <p className="text-sm text-ink-soft">{at.words}</p>
          {at.modelB && <p className="text-sm text-ink-soft">{at.modelB}</p>}
        </div>
      )}
      <div className="flex flex-wrap items-center gap-2">
        <ForTuning page={page} id={id} />
        {id === stretch?.methodId && (
          <button type="button" className="btn" aria-pressed={stretch.showingAll} disabled={page.busy} onClick={stretch.toggleAll}
            aria-label="Show all stretches" title="Show every stretch of this method. The ones not chosen are thin lines">
            Show all {stretch.presets.length}
          </button>
        )}
      </div>
    </Popover>
  );
};

const Chip: React.FC<{ page: ComparePage; id: string; listed: boolean }> = ({ page, id, listed }) => (
  <li className="flex items-center gap-x-2 min-w-0 @max-[40rem]:w-full @max-[40rem]:min-h-target">
    <Toggle page={page} id={id} label={methodShortName(id).short} listed={listed} />
    {!listed && id === page.followed && <UsedForTuning />}
    <span className={listed ? 'ml-auto' : ''}><CurveInfo page={page} id={id} /></span>
  </li>
);

/**
 * The other methods in their families, to switch on and off. `listed`: each row has its (i), as it gets no chip of its
 * own that would push the rows down; otherwise one that is on has its chip. A method without a curve says so in its row.
 */
const OtherList: React.FC<{ page: ComparePage; groups: ReturnType<typeof chipGroups>; listed?: boolean }> = ({ page, groups, listed = false }) => (
  <>
    {groups.map((g) => (
      <div key={g.heading} role="group" aria-label={g.heading}>
        <div className="flex items-center gap-2 text-sm text-ink-soft">{g.heading}{!listed && g.kind === 'family' && <AboutLink id={g.items[0].id} name={g.heading} />}</div>
        <ul>
          {g.items.map((i) => (
            <li key={i.id} className="flex flex-wrap items-center gap-x-2 min-h-target">
              <span className="flex items-center gap-1 min-w-0">
                <Toggle page={page} id={i.id} label={i.label} listed={listed} />
                {!listed && g.kind !== 'family' && <AboutLink id={i.id} />}
              </span>
              {listed && <span className="ml-auto"><CurveInfo page={page} id={i.id} /></span>}
              {page.missingIds.includes(i.id) && <span className={`${listed ? 'w-full' : 'ml-auto'} flex items-center justify-end gap-2 pl-8 text-sm text-ink-soft`}><State page={page} id={i.id} /></span>}
            </li>
          ))}
        </ul>
      </div>
    ))}
  </>
);

/**
 * The curves as chips: legend and switch in one. The values are in the bar, at the mouse and in the (i). What to tune by
 * (the recommended method and the generic curve) is always there, another method while it is drawn or used for tuning.
 * Drawing a curve chooses nothing for Tune; "Use for tuning" in its (i) does. `listed`: the other methods stand open
 * under a heading (the sheet of a phone), not behind a button, and get no chip.
 */
export const CurveChips: React.FC<{ page: ComparePage; listed?: boolean }> = ({ page, listed = false }) => {
  const { availableIds, visibleIds, stretch, followed, series } = page;
  // In the catalogue's order, so that a method keeps its place once it has a curve.
  const listedIds = [...methods().map((m) => m.id).filter((id) => availableIds.includes(id) || page.missingIds.includes(id)), REFERENCE_ID];
  const groups = chipGroups(listedIds, getMethod, (id) => methodShortName(id).short);
  const inGroup = (kind: string) => groups.filter((g) => g.kind === kind).flatMap((g) => g.items.map((i) => i.id));
  // The method with the stretch is there even before it has a curve, so that a stretch can be picked to run it.
  const own = inGroup('own');
  const first = stretch && !own.includes(stretch.methodId) ? [stretch.methodId] : own;
  const others = groups.filter((g) => g.kind === 'family' || g.kind === 'other');
  const shownOthers = listed ? [] : others.flatMap((g) => g.items.map((i) => i.id)).filter((id) => visibleIds.includes(id) || id === followed);

  return (
    <div role="group" aria-label="Curves on the chart" className="flex flex-wrap items-center gap-x-6 max-[1100px]:gap-x-4 gap-y-1 min-w-0">
      <ul className="contents">
        <li className="flex items-center @max-[40rem]:w-full @max-[40rem]:min-h-target">
          <Tick on={page.showRecorded} title="The measured pitch of each note, as dots" onClick={() => page.setShowRecorded(!page.showRecorded)}>
            <svg width="12" height="12" aria-hidden="true" className="shrink-0"><circle cx="6" cy="6" r="3.5" fill="currentColor" /></svg>
            As recorded
          </Tick>
        </li>
        {first.map((id) => <Chip key={id} page={page} id={id} listed={listed} />)}
        {series.filter((s) => s.variant !== undefined).map((s) => (
          <li key={s.variant} className="flex min-h-10 items-center gap-2 text-ink-soft @max-[40rem]:w-full @max-[40rem]:pl-8 @max-[40rem]:pr-10">
            <LineSample method={{ width: 1, dash: variantDash(s, series), marker: 'none', markerFilled: false }} />{s.variant}
          </li>
        ))}
        {[...inGroup('reference'), ...shownOthers].map((id) => <Chip key={id} page={page} id={id} listed={listed} />)}
        {/* Chosen on Tune; it has no curve, it is the zero line. */}
        {followed === ET_ID && <li className="flex min-h-10 items-center gap-2"><b>{page.followedName}</b><UsedForTuning /></li>}
      </ul>
      {others.length > 0 && (listed ? (
        <div className="flex w-full flex-col gap-3 border-t pt-3 mt-1">
          <h3>{OTHER_HEADING}</h3>
          <OtherList page={page} groups={others} listed />
        </div>
      ) : (
        <Popover label={OTHER_HEADING} trigger={<>{OTHER_HEADING}<IconChevron className="rotate-90" /></>}><OtherList page={page} groups={others} /></Popover>
      ))}
    </div>
  );
};
