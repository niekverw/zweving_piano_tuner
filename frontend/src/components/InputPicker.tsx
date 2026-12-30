import React, { useEffect, useId } from 'react';
import { useInputStore, watchDevices } from '../stores/input';
import { CHANNEL_LABEL, changesInput, processingWarning, type ChannelChoice } from '../audio/mic';

/**
 * Which input the microphone button will use, which one is open now, and whether the browser is still changing the
 * sound. A choice is remembered as it is made; a microphone that is on keeps its input until it is started again.
 * A missing input is reported, never replaced.
 */
const InputPicker: React.FC = () => {
  const selection = useInputStore((s) => s.selection);
  const select = useInputStore((s) => s.select);
  const devices = useInputStore((s) => s.devices);
  const savedLabel = useInputStore((s) => s.savedLabel);
  const active = useInputStore((s) => s.active);
  const notice = useInputStore((s) => s.notice);
  const refresh = useInputStore((s) => s.refreshDevices);
  const inputId = useId();
  const channelId = useId();

  useEffect(() => { watchDevices(); void refresh(); }, [refresh]);

  const warning = active ? processingWarning(active) : null;
  const known = devices.some((d) => d.deviceId === selection.deviceId);
  // The chosen device may be absent from the list (unplugged): keep showing it, so nothing changes silently.
  const showSaved = selection.deviceId !== null && !known;
  const twoChannels = (active?.channels ?? 1) >= 2;
  const changedWhileOpen = active !== null && changesInput(selection, active);

  return (
    <section aria-label="Audio input" className="flex flex-col gap-2">
      <div className="flex flex-wrap items-end gap-x-4 gap-y-2">
        <div className="flex flex-col gap-1 min-w-56 flex-1 max-w-md">
          <label htmlFor={inputId} className="text-sm text-ink-soft">Input</label>
          <select
            id={inputId}
            value={selection.deviceId ?? ''}
            onChange={(e) => select({ deviceId: e.target.value === '' ? null : e.target.value, channel: selection.channel })}
          >
            <option value="">Default input of the browser</option>
            {showSaved && <option value={selection.deviceId!}>{savedLabel ?? 'Saved input'} (not connected)</option>}
            {devices.map((d, i) => (
              <option key={d.deviceId} value={d.deviceId}>{d.label || `Input ${i + 1}`}</option>
            ))}
          </select>
        </div>
        {twoChannels && (
          <div className="flex flex-col gap-1 min-w-56 flex-1 max-w-md">
            <label htmlFor={channelId} className="text-sm text-ink-soft">Channel</label>
            <select
              id={channelId}
              value={selection.channel}
              onChange={(e) => select({ deviceId: selection.deviceId, channel: e.target.value as ChannelChoice })}
            >
              {(Object.keys(CHANNEL_LABEL) as ChannelChoice[]).map((c) => (
                <option key={c} value={c}>{CHANNEL_LABEL[c]}</option>
              ))}
            </select>
          </div>
        )}
        <p className="text-ink-soft pb-3" role="status">
          {active ? <>Listening to <span className="text-ink">{active.label}</span></> : 'Microphone is off'}
        </p>
      </div>
      {changedWhileOpen && <p className="text-ink">This input is used the next time you press Start mic.</p>}
      {notice && <p role="alert" className="text-ink">! {notice}</p>}
      {warning && <p role="alert" className="text-ink">! {warning}</p>}
    </section>
  );
};

export default InputPicker;
