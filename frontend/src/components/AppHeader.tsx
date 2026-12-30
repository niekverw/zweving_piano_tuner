import React from 'react';
import { Link, NavLink, useMatch } from 'react-router';
import { useSessionStore } from '../stores/session';
import AccountMenu from './AccountMenu';
import AppearanceMenu from './AppearanceMenu';
import PianoMenu from './PianoMenu';
import PhoneBar from './PhoneBar';
import Wordmark from './Wordmark';
import LogoTile from './LogoTile';
import { usePhone, useWide } from '../shared/usePhone';
import { IconChevron, IconHelp, IconMic, IconSettings } from '../assets/icons';
import { useInputStore } from '../stores/input';
import { useAccount } from '../stores/account';
import { useHelp } from '../shared/useHelp';
import { useSettingsPanel, type SettingsSection } from '../stores/settingsPanel';
import { useOfferedIds } from '../methods';
import { stepStatuses } from '../shared/pianoSummary';

/** Where Settings opens on a page; elsewhere at its top. */
const SECTION: Partial<Record<string, SettingsSection>> = { record: 'recording', tune: 'tuning' };

/**
 * 56 px header: the way to all pianos, the open piano with all that can be done with it behind its name, the three steps
 * with their real status, and the microphone, appearance, help, settings and account. Every step is always a link; the current
 * one is solid. Below 1280 px the steps wrap onto their own row when they do not fit; below 640 px they show their names
 * only. A piano on a phone has PhoneBar instead; the other pages there have no microphone, so its button is left out.
 */
const AppHeader: React.FC = () => {
  const match = useMatch('/pianos/:id/*');
  const id = match?.params.id ? Number(match.params.id) : null;
  const piano = useSessionStore((s) => s.currentSession);
  const status = useSessionStore((s) => s.pianoStatus);
  const keyStatuses = useSessionStore((s) => s.keyStatuses);
  const runs = useSessionStore((s) => s.tuningRuns);
  const analysisResults = useSessionStore((s) => s.analysisResults);
  const resultsLoaded = useSessionStore((s) => s.analysisResultsLoaded);
  const runsLoaded = useSessionStore((s) => s.tuningRunsLoaded);
  const selectedMidi = useSessionStore((s) => s.selectedMidi);
  const marks = useSessionStore((s) => s.tuningMarks);
  const marksState = useSessionStore((s) => s.tuningMarksState);

  const offered = useOfferedIds();

  const phone = usePhone();
  const settings = useSettingsPanel();
  const beside = useWide();
  const active = useInputStore((st) => st.active);
  const accountKnown = useAccount((s) => s.username !== undefined);
  const recording = useInputStore((st) => st.recording);
  const open = id !== null && piano?.id === id && status === 'ready' ? piano : null;
  const steps = open ? stepStatuses({ piano: open, keyStatuses, results: analysisResults, runs, resultsLoaded, runsLoaded, offered, marks }) : null;
  const micState = active ? `Listening to ${active.label}` : 'Microphone off';
  const openSettings = () => settings.show(SECTION[match?.params['*'] ?? ''] ?? null);
  // Beside the page the button stays in sight: it closes too, and is drawn as on while Settings is open.
  const switchedOn = beside && settings.open !== null;
  const { show: showHelp } = useHelp();
  const openHelp = () => showHelp(id === null ? 'about' : 'guide');
  const openMicrophone = () => settings.show('microphone');
  const q = selectedMidi !== null ? `?note=${selectedMidi}` : '';

  const stepLinks = open && steps ? [
    { to: `/pianos/${open.id}/record${q}`, name: 'Record', info: steps.record },
    { to: `/pianos/${open.id}/analysis${q}`, name: 'Analyze', info: steps.analysis },
    { to: `/pianos/${open.id}/tune${q}`, name: 'Tune', info: steps.tune },
  ] : [];
  const counts = {
    recorded: resultsLoaded ? Object.keys(keyStatuses).length : open?.recorded_count ?? null,
    marked: marksState === 'ready' ? marks.length : null,
  };

  if (phone && open) return <PhoneBar piano={open} counts={counts} steps={stepLinks} onHelp={openHelp} onSettings={openSettings} onMicrophone={openMicrophone} />;

  return (
    <header className="flex min-h-14 flex-wrap items-center gap-x-3 xl:gap-x-5 px-(--size-gutter) whitespace-nowrap">
      <div className="flex min-w-0 max-sm:flex-1 max-sm:basis-0 h-14 items-center gap-2">
        {/* The name can't be underlined: it gets the wash of a step, and the padding goes into the gutter. */}
        <Link to="/" title="All pianos" className={`relative flex shrink-0 items-center gap-2 ${
          open ? 'h-12 hover:underline' : 'h-10 -mx-2 px-2 rounded-control hover:bg-wash after:absolute after:inset-x-0 after:-inset-y-1'}`}>
          {open ? <><LogoTile size={24} />Pianos</> : <Wordmark />}
        </Link>
        {/* What the app is, beside its name: from 768 px, where the account and microphone names still leave room. */}
        {id === null && !phone && <p className="ml-1 hidden md:block translate-y-[3px] text-sm text-ink-soft">A free piano tuner and analyzer</p>}
        {open && (
          <>
            <span aria-hidden="true" className="text-ink-soft">/</span>
            {/* The name stays where it is as text: the button's padding goes into the gap. */}
            <div className="-ml-2 min-w-0">
              <PianoMenu piano={open} counts={counts} align="left"
                trigger={<><b className="truncate sm:max-w-32 md:max-w-56 text-lg">{open.name}</b><IconChevron size={18} className="rotate-90 shrink-0" /></>} />
            </div>
          </>
        )}
      </div>

      {stepLinks.length > 0 && (
        <nav aria-label="Steps" className="order-last flex w-full gap-1 pb-1 lg:order-none lg:w-auto lg:pb-0">
          {stepLinks.map((s) => (
            <NavLink
              key={s.name}
              to={s.to}
              className={({ isActive }) =>
                `relative flex h-10 items-center gap-2 rounded-control px-2 xl:px-3 after:absolute after:inset-x-0 after:-inset-y-1 ${
                  isActive ? 'bg-ink text-on-ink' : 'hover:bg-wash'}`}
            >
              {({ isActive }) => (
                <>
                  <span className="font-medium">{s.name}</span>
                  {s.info && <span className={`hidden sm:inline text-sm ${isActive ? '' : 'text-ink-soft'}`}>{s.info}</span>}
                </>
              )}
            </NavLink>
          ))}
        </nav>
      )}

      {/* The last word ends at the page edge, not its padding. basis 0 and min-w-0: a long device name ends in an ellipsis instead of adding a row. */}
      {/* The account button is as wide as the name, and pushes the others: they're drawn once it's known. */}
      <div className={`flex h-14 -mr-2 flex-1 basis-0 min-w-0 max-sm:flex-none items-center justify-end ${accountKnown ? '' : 'invisible'}`}>
        {recording && (
          <span className="flex shrink-0 items-center gap-2 mr-2 font-bold" role="status">
            <span aria-hidden="true" className="inline-block size-3 rounded-full bg-ink" />
            REC
          </span>
        )}
        {!phone && (
          <button type="button" className="btn btn-quiet px-2! min-w-0" aria-label={`${micState}, open settings`} title={micState} onClick={openMicrophone}>
            <IconMic size={20} className="shrink-0" />
            {/* Filled while listening, hollow when off: the words say it too. */}
            <span aria-hidden="true" className={`inline-block shrink-0 size-2 rounded-full border border-ink ${active ? 'bg-ink' : ''}`} />
            <span className="hidden sm:inline truncate max-w-24 2xl:max-w-56">{active ? active.label : 'Mic off'}</span>
          </button>
        )}
        <AppearanceMenu />
        <button type="button" className="btn btn-quiet px-2!" aria-label="Help" title="Help" aria-haspopup="dialog" onClick={openHelp}><IconHelp size={20} /></button>
        <button type="button" className="btn btn-quiet px-2!" aria-label="Settings" aria-expanded={settings.open !== null} data-on={switchedOn || undefined} onClick={switchedOn ? settings.close : openSettings}>
          <IconSettings size={20} />
          <span className="hidden xl:inline">Settings</span>
        </button>
        <AccountMenu />
      </div>
    </header>
  );
};

export default AppHeader;
