import React, { useEffect, useRef } from 'react';
import { createPortal } from 'react-dom';
import InputPicker from './InputPicker';
import { usePhone, useWide } from '../shared/usePhone';
import { AUTO_MARK_MS, useSettings, type Settings } from '../stores/settings';
import { useSettingsPanel, type SettingsSection } from '../stores/settingsPanel';

/** One block of settings: a rule above it (except the first), 32 px from its neighbours, 8 px inside. Its heading takes the focus when Settings opens there. */
const Group: React.FC<{ id: SettingsSection; title: string; children: React.ReactNode }> = ({ id, title, children }) => (
  <section className="flex flex-col gap-2 border-t pt-4 first-of-type:border-t-0 first-of-type:pt-0" aria-labelledby={`settings-${id}`}>
    <h3 id={`settings-${id}`} data-section={id} tabIndex={-1}>{title}</h3>
    {children}
  </section>
);

type Check = { [K in keyof Settings]: Settings[K] extends boolean ? K : never }[keyof Settings];

/**
 * Every preference of this browser, on one page and always in this order; `request` says at which section it opens. A side
 * drawer, not a modal: the page keeps working, so live metering and a recording in progress are not interrupted. On a wide
 * screen it stands beside the page (.beside-settings), else over it. A change takes effect and is stored as it is made.
 * Escape closes and gives the focus back to the button that opened it. Beside the page the header's Settings button
 * closes it too; over the page, which covers that button, there is a Close button.
 */
const SettingsDrawer: React.FC<{ request: { at: SettingsSection | null } }> = ({ request }) => {
  const ref = useRef<HTMLElement>(null);
  const close = useSettingsPanel((s) => s.close);
  const phone = usePhone();
  const beside = useWide();
  const head = useRef<HTMLDivElement>(null);
  const { set, ...settings } = useSettings();
  const check = (key: Check, label: string, about?: string) => (
    <label>
      <input type="checkbox" checked={settings[key]} onChange={(e) => set(key, e.target.checked)} />
      <span>{label}{about && <span className="block text-sm text-ink-soft">{about}</span>}</span>
    </label>
  );

  useEffect(() => {
    const opener = document.activeElement as HTMLElement | null;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') close();
    };
    document.addEventListener('keydown', onKey);
    return () => {
      document.removeEventListener('keydown', onKey);
      if (opener && document.contains(opener)) opener.focus();
    };
  }, [close]);

  useEffect(() => {
    const panel = ref.current;
    const heading = request.at && panel?.querySelector<HTMLElement>(`[data-section="${request.at}"]`);
    if (panel && heading) {
      heading.focus({ preventScroll: true });
      panel.scrollTop = heading.offsetTop - (head.current?.offsetHeight ?? 0) - 16;
    } else {
      panel?.focus();
    }
  }, [request]);

  return createPortal(
    <aside
      ref={ref}
      tabIndex={-1}
      role="complementary"
      aria-label="Settings"
      className={`surface rounded-none! border-0! border-l! border-ink! fixed ${beside ? 'top-14 border-t!' : 'top-0'} right-0 bottom-0 z-drawer w-full sm:w-drawer overflow-y-auto overscroll-contain p-5 scroll-pt-16 safe-drawer flex flex-col gap-4 outline-none!`}
    >
      <div ref={head} className="sticky -top-5 z-10 -mx-5 -mt-5 flex min-h-14 shrink-0 items-center justify-between gap-4 border-b bg-page px-5 py-2">
        <h2>Settings</h2>
        {!beside && <button type="button" className="btn" onClick={close}>Close</button>}
      </div>
      <p className="text-sm text-ink-soft">These apply to every piano in this browser.</p>

      <Group id="microphone" title="Microphone">
        <InputPicker />
      </Group>

      <Group id="tuning" title="Tuning">
        {check('tuneChime', 'Chime when the pitch is right', 'The microphone is off while it sounds.')}
        {check('tuneAutoMark', 'Mark and go on automatically', `When a string that sounds alone is in tune for ${AUTO_MARK_MS / 1000} seconds. Not when its pitch is an estimate.`)}
        {check('tuneFollowKey', 'Follow the key I play', 'When the app hears another note steadily, it goes there.')}
        <div className="flex flex-col gap-1">
          <label htmlFor="sensitivity">Sensitivity</label>
          <input
            id="sensitivity" type="range" min={0} max={1} step={0.05}
            value={1 - settings.sensitivityThreshold}
            onChange={(e) => set('sensitivityThreshold', 1 - parseFloat(e.target.value))}
            aria-valuetext={`Accepts readings with at least ${Math.round(settings.sensitivityThreshold * 100)} percent confidence`}
          />
          <p className="text-sm text-ink-soft">The app ignores readings below {Math.round(settings.sensitivityThreshold * 100)}% confidence. Slide right to count weaker ones too.</p>
        </div>
      </Group>

      <Group id="recording" title="Recording">
        {check('autoAdvance', 'Go to the next note after saving')}
      </Group>

      <Group id="keyboard" title="Keyboard">
        {check('playOnKeyPress', 'Play the recording when I choose a key')}
        {!phone && check('singleKeyShortcuts', 'Single-key shortcuts', 'On Tune, press B for Back, M for Mark tuned and N for Next.')}
      </Group>
    </aside>,
    document.body,
  );
};

export default SettingsDrawer;
