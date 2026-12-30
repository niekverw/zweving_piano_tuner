import React, { useEffect, useId, useRef, useState } from 'react';
import { IconChevron } from '../../assets/icons';
import { LineSample } from '../../components/LineSample';
import OutLink from '../../components/OutLink';
import { getMethod, hiddenMethods, isMain, isResearch, MAIN_HEADING, methodName, methodShortName, OTHER_HEADING, referenceMethod, recommendedId, type Method, type MethodAbout } from '../../methods';
import type { ProfileInfo } from '../../types';
import { useAboutTarget } from './aboutTarget';
import { CURVE, RESEARCH } from '../../shared/documents';
import { presetWords } from '../../shared/profiles';

const COUNT_WORDS = ['no', 'one', 'two', 'three', 'four', 'five', 'six'];

interface Block {
  key: string;
  title: string;
  about: MethodAbout;
  tag?: string | null;
  /** The methods that share this block: a line sample, a difference line and a source each. */
  members: Method[];
}

/** One block per method, and one per group of variants (shared text plus one line on each difference). */
function aboutBlocks(methods: readonly Method[]): Block[] {
  const blocks: Block[] = [];
  const byGroup = new Map<string, Block>();
  for (const m of methods) {
    const group = m.about.group;
    if (group) {
      let b = byGroup.get(group);
      if (!b) {
        // The group's shared text is carried on each member; the first one speaks for the group.
        b = { key: group, title: m.about.group_name ?? group, about: m.about, members: [] };
        byGroup.set(group, b);
        blocks.push(b);
      }
      b.members.push(m);
    } else {
      blocks.push({ key: m.id, title: m.name, about: m.about, tag: m.tag, members: [m] });
    }
  }
  for (const b of blocks) {
    if (byGroup.has(b.key) && b.members.length > 1) b.title = `${b.title} (${COUNT_WORDS[b.members.length] ?? b.members.length} variants)`;
  }
  return blocks;
}

/** The stretch presets as one line, from the server's own descriptions: "Mild: least stretch; Normal: ...". */
function stretchLine(presets: readonly ProfileInfo[]): string {
  return presets.map((p) => { const w = presetWords(p); return `${w.label}: ${w.line}`; }).join('; ');
}

const lowerFirst = (t: string) => t.charAt(0).toLowerCase() + t.slice(1);

const origin = (a: MethodAbout) => (a.origin === 'ours' ? "this app's method" : a.origin === 'reference' ? 'reference' : `published, ${a.by ?? ''}`.replace(/, $/, ''));

/** One method (or group of variants): its name and aim on one line; the full text opens on request, and is not remembered. */
const AboutBlock: React.FC<{ block: Block; followed: string | null; stretch?: StretchAbout }> = ({ block: b, followed, stretch }) => {
  const [open, setOpen] = useState(false);
  const bodyId = useId();
  const button = useRef<HTMLButtonElement>(null);
  const asked = useAboutTarget((s) => s.key === b.key);
  useEffect(() => {
    if (!asked) return;
    setOpen(true);
    // After the text has opened: before that the page may be too short to bring the block to the top. After a sheet
    // that was open has closed, too: the page behind one takes no focus.
    requestAnimationFrame(() => {
      button.current?.focus({ preventScroll: true });
      button.current?.scrollIntoView?.({ block: 'start' });
    });
    useAboutTarget.getState().done();
  }, [asked]);
  return (
    <article id={`about-${b.key}`} className="border-b last:border-0 scroll-mt-4" aria-label={b.title}>
      <h4>
        <button ref={button} type="button" aria-expanded={open} aria-controls={bodyId} onClick={() => setOpen((v) => !v)} className="w-full flex items-start gap-2 py-3 text-left">
          {/* Chevron and line sample sit in boxes as high as a text line, so all of the first line shares one centre. */}
          <span className="h-5 w-4 shrink-0 flex items-center text-ink-soft"><IconChevron className={open ? 'rotate-90' : undefined} /></span>
          <span className="h-5 w-8 shrink-0 flex items-center">
            {b.members.length === 1 && <LineSample method={b.members[0]} ink={b.members[0].id === followed} />}
          </span>
          <span className="flex-1 min-w-0 flex flex-col lg:flex-row lg:gap-4">
            <span className="text-ink">{b.title}{b.members.some((m) => m.recommended) && <span className="text-ink-soft"> · recommended</span>}</span>
            {!open && <span className="text-ink-soft min-w-0 lg:flex-1">{b.about.aim}</span>}
          </span>
        </button>
      </h4>
      {open && (
        <div id={bodyId} className="pl-4 sm:pl-16 pb-4 flex flex-col gap-2">
          <p className="text-ink-soft text-xs">{origin(b.about)}{b.tag ? ` · ${b.tag}` : ''}</p>
          <dl className="text-ink-soft max-w-reading space-y-1">
            <div><dt className="font-semibold inline mr-2">What it does</dt><dd className="inline">{b.about.aim}</dd></div>
            {b.about.how && <div><dt className="font-semibold inline mr-2">How</dt><dd className="inline">{b.about.how}</dd></div>}
            <div><dt className="font-semibold inline mr-2">Good when</dt><dd className="inline">{b.about.good_when}</dd></div>
            {b.about.weakness && <div><dt className="font-semibold inline mr-2">Weakness</dt><dd className="inline">{b.about.weakness}</dd></div>}
            {b.members.length === 1 && <div><dt className="font-semibold inline mr-2">Source</dt><dd className="inline">{b.about.source}</dd></div>}
            {stretch && b.key === stretch.methodId && <div><dt className="font-semibold inline mr-2">Stretch</dt><dd className="inline">{stretchLine(stretch.presets)}</dd></div>}
          </dl>
          {b.about.origin === 'ours' && <p><OutLink href={CURVE.path}>How the {b.title} works</OutLink></p>}
          {b.members.length > 1 && (
            <ul className="text-ink-soft max-w-reading space-y-2">
              {b.members.map((m) => (
                <li key={m.id}>
                  <LineSample method={m} ink={m.id === followed} className="inline-block align-middle mr-2" />
                  <span className="text-ink">{m.name}</span>{isResearch(m) && ' (research)'}: {m.about.variant} <span className="text-ink-soft">Source: {m.about.source}</span>
                </li>
              ))}
            </ul>
          )}
        </div>
      )}
    </article>
  );
};

interface StretchAbout { methodId: string; presets: readonly ProfileInfo[] }

/** The content of the About section: which method to use, why octaves are stretched, then one block per method or group of variants. */
export const AboutMethods: React.FC<{ methods: readonly Method[]; followed: string | null; stretch?: StretchAbout }> = ({ methods, followed, stretch }) => (
  <div className="flex flex-col gap-2">
    <div className="text-ink-soft max-w-reading space-y-2">
      {recommendedId() && (
        <p>
          <span className="text-ink">Which one to use?</span> Use the {methodName(recommendedId()!)} when {lowerFirst(getMethod(recommendedId()!)!.about.good_when)}{referenceMethod() && ` If you haven’t recorded anything yet, use ${methodShortName(referenceMethod()!.id).short}, the average of 16 grand pianos.`} Methods marked research are there to compare, not to tune by.
        </p>
      )}
      <p>
        <span className="text-ink">Why do you need a curve?</span> Piano strings are stiff, which makes their partials (overtones) a little too high. That’s why octaves are tuned slightly wider than exactly double, and the curve says how much. In a 2:1 octave, the 2nd partial of the lower note lines up with the 1st partial of the upper note. In a 4:2 octave the 4th lines up with the 2nd, and so on for 6:3 and 8:4. The higher the numbers, the wider the octave.
      </p>
      <p>
        <span className="text-ink">Where do the methods come from?</span> <OutLink href={`${RESEARCH.path}#curve`}>What research says about tuning curves</OutLink>
      </p>
    </div>
    {[{ title: MAIN_HEADING, list: methods.filter(isMain) }, { title: OTHER_HEADING, list: methods.filter((m) => !isMain(m)) }].map(({ title, list }) => list.length > 0 && (
      <div key={title} className="pt-2">
        <h3 className="text-ink-soft">{title}</h3>
        {aboutBlocks(list).map((b) => <AboutBlock key={b.key} block={b} followed={followed} stretch={stretch} />)}
      </div>
    ))}
    {hiddenMethods().length > 0 && (
      <p className="text-ink-soft">Not offered: {hiddenMethods().map((m) => m.hidden_label ?? m.name).join(', ')}.</p>
    )}
  </div>
);
