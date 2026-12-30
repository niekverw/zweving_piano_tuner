import React, { useEffect, useState } from 'react';
import { Link, NavLink, useLocation } from 'react-router';
import Dialog from './Dialog';
import ThemeChoice from './ThemeChoice';
import LogoTile from './LogoTile';
import { Apart } from './Menu';
import { IconAppearance, IconChevron, IconHelp, IconMic, IconMore, IconSettings } from '../assets/icons';
import { pianoItems, type PianoCounts } from '../shared/pianoItems';
import { useAccountActions } from '../shared/useAccountActions';
import { usePhoneNotes } from '../shared/usePhoneNotes';
import { useAccount } from '../stores/account';
import { useInputStore } from '../stores/input';
import { usePhoneSheet } from '../stores/phoneSheet';
import type { Session } from '../types';

export interface StepLink { to: string; name: string; info: string | null }

/** The microphone on or off, in a drawing and a dot: filled while listening. It opens the settings, where the input is. */
const MicLight: React.FC<{ onClick: () => void }> = ({ onClick }) => {
  const active = useInputStore((s) => s.active);
  return (
    <button type="button" className="btn btn-quiet min-w-12 min-h-12 px-2!" onClick={onClick} aria-label={`${active ? `Listening to ${active.label}` : 'Microphone off'}, open settings`}>
      <IconMic size={20} />
      <span aria-hidden="true" className={`inline-block size-2 rounded-full border border-ink ${active ? 'bg-ink' : ''}`} />
    </button>
  );
};

/**
 * Behind "...", named after the piano: first what is the same on every page, then what the page puts there, and the
 * account at the end. The piano's actions are folded where the page has controls of its own (Tune), so that those stay in
 * sight. On its side Tune and Record have no top line, so the three pages come first here (.sheet-steps).
 */
const MoreSheet: React.FC<{ piano: Session; counts: PianoCounts; steps: StepLink[]; onHelp: () => void; onSettings: () => void }> = ({ piano, counts, steps, onHelp, onSettings }) => {
  const { close, setSlot } = usePhoneSheet();
  const username = useAccount((s) => s.username);
  const actions = useAccountActions();
  const { pathname } = useLocation();
  const [actionsOpen, setActionsOpen] = useState(!pathname.endsWith('/tune'));
  const [appearance, setAppearance] = useState(false);
  const progress = steps.filter((s) => s.info).map((s) => `${s.name}: ${s.info}`).join(' · ');
  return (
    <Dialog title={piano.name} onClose={close} closeButton>
      <div className="flex flex-col gap-4">
        <nav aria-label="Steps" className="sheet-steps">
          {steps.map((s) => <NavLink key={s.name} to={s.to} onClick={close} className={({ isActive }) => `btn min-h-12 ${isActive ? 'btn-primary' : ''}`}>{s.name}</NavLink>)}
        </nav>
        {progress && <p className="text-sm text-ink-soft">{progress}</p>}
        {/* Appearance, Help and Settings are drawings in the order of the header: the words do not fit beside each other in every font. */}
        <div className="flex items-center gap-2">
          <button type="button" className="btn min-h-12 mr-auto" aria-label={`Actions for ${piano.name}`} aria-expanded={actionsOpen} onClick={() => setActionsOpen(!actionsOpen)}>
            Actions<IconChevron size={18} className={actionsOpen ? '-rotate-90' : 'rotate-90'} />
          </button>
          <button type="button" className="btn size-12 shrink-0 p-0!" aria-label="Appearance" aria-expanded={appearance} onClick={() => setAppearance(!appearance)}><IconAppearance size={20} /></button>
          <button type="button" className="btn size-12 shrink-0 p-0!" aria-label="Help" onClick={() => { close(); onHelp(); }}><IconHelp size={20} /></button>
          <button type="button" className="btn size-12 shrink-0 p-0!" aria-label="Settings" onClick={() => { close(); onSettings(); }}><IconSettings size={20} /></button>
        </div>
        {appearance && <ThemeChoice />}
        {actionsOpen && (
          <ul aria-label={`Actions for ${piano.name}`}>
            {pianoItems(piano, counts).map((item) => (
              <React.Fragment key={item.label}>
                {item.apart && <Apart />}
                <li><button type="button" className="min-h-target w-full text-left" onClick={() => { close(); item.onSelect(); }}>{item.label}</button></li>
              </React.Fragment>
            ))}
          </ul>
        )}
        <div ref={setSlot} className="empty:hidden" />
        {username && <p className="truncate border-t pt-4 text-sm text-ink-soft">Signed in as {username}</p>}
        <div className="flex flex-wrap gap-2 empty:hidden">
          {actions.map((a) => <button key={a.label} type="button" className="btn min-h-12 flex-auto" onClick={() => { close(); a.onSelect(); }}>{a.label}</button>)}
        </div>
      </div>
    </Dialog>
  );
};

interface PhoneBarProps { piano: Session; counts: PianoCounts; steps: StepLink[]; onHelp: () => void; onSettings: () => void; onMicrophone: () => void }

/**
 * The header of a piano on a phone: one line with the three pages always in sight, and below it only what must be said.
 * On its side Tune and Record have the menu inside the field instead (PhoneCorner).
 */
const PhoneBar: React.FC<PhoneBarProps> = ({ piano, counts, steps, onHelp, onSettings, onMicrophone }) => {
  const { pathname } = useLocation();
  const { open, show, close } = usePhoneSheet();
  // Swiping back leaves the page without closing what is open over it.
  useEffect(() => close, [pathname, close]);
  const notes = usePhoneNotes();
  return (
    <>
      <header className="phone-bar">
        <div className="flex min-h-12 items-center">
          <Link to="/" aria-label="All pianos" className="btn btn-quiet min-w-12 min-h-12 px-2!"><LogoTile size={28} /></Link>
          <nav aria-label="Steps" className="flex min-w-0 flex-1 justify-around">
            {steps.map((s) => (
              <NavLink key={s.name} to={s.to} className={({ isActive }) =>
                `relative flex h-10 min-w-12 items-center justify-center rounded-control px-2 text-sm font-medium after:absolute after:inset-x-0 after:-inset-y-1 ${isActive ? 'bg-ink text-on-ink' : ''}`}>
                {s.name}
              </NavLink>
            ))}
          </nav>
          <MicLight onClick={onMicrophone} />
          <button type="button" className="btn btn-quiet min-w-12 min-h-12 px-2!" aria-label="More" aria-haspopup="dialog" onClick={() => show('more')}><IconMore size={20} /></button>
        </div>
        {notes.length > 0 && <p className="pb-1 text-center text-xs font-semibold">{notes.join(' · ')}</p>}
      </header>
      {open === 'more' && <MoreSheet piano={piano} counts={counts} steps={steps} onHelp={onHelp} onSettings={onSettings} />}
    </>
  );
};

export default PhoneBar;
