import React, { useEffect, useId, useState } from 'react';
import Dialog from '../components/Dialog';
import DialogActions from '../components/DialogActions';
import FieldError from '../components/FieldError';
import { IconChevron } from '../assets/icons';
import { getAnalysisStatus, getTuningProgress } from '../api/client';
import type { Session, SessionCreate } from '../types';
import { midiToNoteName } from '../utils/midi';
import StringLayoutControls from './StringLayoutControls';
import { A4_RANGE } from './pianoPitch';
import {
  ALL_KEYS, EMPTY_FORM, KEY_PRESETS, describeRange, describeStrings, outsideLine, presetFor, stringsIn, oldPitchLine, publicLine, toPayload, validate, validateA4, valuesFromPiano,
  type PianoFormValues,
} from './pianoForm';
import { useSessionStore } from '../stores/session';
import InfoTip from '../components/InfoTip';

interface PianoFormProps {
  /** The piano being edited, or null to create a new one. */
  piano: Session | null;
  onClose: () => void;
  /** Resolves true when the server accepted the data. */
  onSubmit: (payload: SessionCreate) => Promise<boolean>;
}

const OTHER = 'other';

/** The notes with a recording and those of the tuned strings, on the server. Unknown is no reason to say anything. */
function useStoredNotes(piano: Session | null) {
  const [notes, setNotes] = useState<{ recorded: number[]; tuned: number[] }>({ recorded: [], tuned: [] });
  const id = piano?.id;
  useEffect(() => {
    if (id === undefined) return;
    let cancelled = false;
    Promise.all([getAnalysisStatus(id), getTuningProgress(id)])
      .then(([statuses, marks]) => { if (!cancelled) setNotes({ recorded: Object.keys(statuses).map(Number), tuned: marks.map((m) => m.midi_note) }); })
      .catch(() => { /* only a remark is missing */ });
    return () => { cancelled = true; };
  }, [id]);
  return notes;
}

const KeySelect: React.FC<{ label: string; value: number; from: number; to: number; onChange: (midi: number) => void }> = ({ label, value, from, to, onChange }) => (
  <label className="flex flex-1 flex-col gap-1">
    {label}
    <select value={value} onChange={(e) => onChange(Number(e.target.value))}>
      {Array.from({ length: to - from + 1 }, (_, i) => from + i).map((m) => <option key={m} value={m}>{midiToNoteName(m)}</option>)}
    </select>
  </label>
);

/** Everything that describes the instrument, for a new piano and for editing one: one column, so nothing can run past the dialog. */
const PianoForm: React.FC<PianoFormProps> = ({ piano, onClose, onSubmit }) => {
  const [before] = useState<PianoFormValues>(() => (piano ? valuesFromPiano(piano) : EMPTY_FORM));
  const [values, setValues] = useState(before);
  const changed = JSON.stringify(toPayload(values)) !== JSON.stringify(toPayload(before));
  const [stringsOpen, setStringsOpen] = useState(false);
  const { recorded, tuned } = useStoredNotes(piano);
  const [touched, setTouched] = useState(false);
  const [saving, setSaving] = useState(false);
  const failure = useSessionStore((s) => s.failure);
  const [submitted, setSubmitted] = useState(false);
  const ids = { name: useId(), make: useId(), model: useId(), keys: useId(), strings: useId(), stringsNow: useId(), stringsPanel: useId(), mic: useId(), private: useId(), nameErr: useId(), a4: useId(), a4Err: useId() };

  const nameError = touched ? validate(values) : null;
  const a4Error = touched ? validateA4(values) : null;
  const oldPitch = oldPitchLine(tuned.length, before, values);
  const outside = outsideLine(recorded, tuned, values);
  const set = <K extends keyof PianoFormValues>(key: K, v: PianoFormValues[K]) => setValues((cur) => ({ ...cur, [key]: v }));

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    setTouched(true);
    if (validate(values) !== null || validateA4(values) !== null) return;
    setSaving(true);
    setSubmitted(true);
    const ok = await onSubmit(toPayload(values));
    setSaving(false);
    if (ok) onClose();
  };

  return (
    <Dialog title={piano ? 'Edit piano' : 'New piano'} onClose={onClose} busy={saving} unsaved={changed}>
      <form onSubmit={submit} noValidate className="flex flex-col gap-4">
        <div className="flex flex-col gap-1">
          <label htmlFor={ids.name} className="font-medium">Name</label>
          <input
            id={ids.name}
            value={values.name}
            onChange={(e) => set('name', e.target.value)}
            placeholder="For example: Steinway B, living room"
            aria-required="true"
            aria-invalid={nameError !== null}
            aria-describedby={nameError ? ids.nameErr : undefined}
            autoComplete="off"
          />
          {nameError && <FieldError id={ids.nameErr}>{nameError}</FieldError>}
        </div>

        <div className="grid gap-4 sm:grid-cols-2">
        <div className="flex flex-col gap-1">
          <label htmlFor={ids.make} className="font-medium">Make <span className="text-ink-soft font-normal">(optional)</span></label>
          <input id={ids.make} value={values.piano_make} onChange={(e) => set('piano_make', e.target.value)} placeholder="Steinway" autoComplete="off" />
        </div>

        <div className="flex flex-col gap-1">
          <label htmlFor={ids.model} className="font-medium">Model <span className="text-ink-soft font-normal">(optional)</span></label>
          <input id={ids.model} value={values.piano_model} onChange={(e) => set('piano_model', e.target.value)} placeholder="Model B" autoComplete="off" />
        </div>
        </div>

        <div className="flex flex-col gap-1">
          <label htmlFor={ids.keys} className="font-medium">Keys</label>
          <select
            id={ids.keys}
            value={values.otherKeys ? OTHER : presetFor(values) ?? OTHER}
            onChange={(e) => {
              const preset = KEY_PRESETS[Number(e.target.value)];
              setValues((cur) => ({ ...cur, ...(preset && { key_min: preset.key_min, key_max: preset.key_max }), otherKeys: !preset }));
            }}
          >
            {KEY_PRESETS.map((p, i) => <option key={i} value={i}>{p.of && `${p.of}, `}{describeRange(p)}</option>)}
            <option value={OTHER}>Other</option>
          </select>
          {values.otherKeys && (
            <div className="mt-1 flex items-end gap-4">
              <KeySelect label="Lowest key" value={values.key_min} from={ALL_KEYS.key_min} to={values.key_max - 1} onChange={(m) => set('key_min', m)} />
              <KeySelect label="Highest key" value={values.key_max} from={values.key_min + 1} to={ALL_KEYS.key_max} onChange={(m) => set('key_max', m)} />
              <output className="flex h-12 w-16 shrink-0 items-center">{values.key_max - values.key_min + 1} keys</output>
            </div>
          )}
          <p role="status" className="empty:hidden">{outside}</p>
        </div>

        <div className="flex flex-col gap-1">
          <span id={ids.strings} className="font-medium">Strings per note</span>
          <button
            type="button"
            className="btn min-h-12 justify-between font-normal!"
            aria-labelledby={`${ids.strings} ${ids.stringsNow}`}
            aria-expanded={stringsOpen}
            aria-controls={ids.stringsPanel}
            onClick={() => setStringsOpen(!stringsOpen)}
          >
            <span id={ids.stringsNow}>{describeStrings(values)}</span>
            <IconChevron size={20} className={stringsOpen ? '-rotate-90' : 'rotate-90'} />
          </button>
          <div id={ids.stringsPanel} className="mt-2 empty:hidden">
            {stringsOpen && (
              <StringLayoutControls range={values} layout={stringsIn(values).layout} onChange={(layout) => set('strings', { layout, range: { key_min: values.key_min, key_max: values.key_max } })} />
            )}
          </div>
        </div>

        <div className="flex flex-col gap-1">
          <span className="flex items-center gap-2">
            <label htmlFor={ids.a4} className="font-medium">Pitch of A4</label>
            <InfoTip label="About Pitch of A4" text="440 Hz is standard. For an old piano, or one that’s far too low, use the pitch it has now. To see that pitch, turn on As recorded on Analyze. A higher pitch puts more tension on the strings." />
          </span>
          <span className="flex items-center gap-2">
            <input
              id={ids.a4}
              type="number"
              inputMode="numeric"
              min={A4_RANGE.min}
              max={A4_RANGE.max}
              step={1}
              value={values.a4}
              onChange={(e) => set('a4', e.target.value)}
              aria-invalid={a4Error !== null}
              aria-describedby={a4Error ? ids.a4Err : undefined}
              className="w-24!"
            />
            Hz
          </span>
          {a4Error && <FieldError id={ids.a4Err}>{a4Error}</FieldError>}
          <p role="status" className="empty:hidden">{oldPitch}</p>
        </div>

        <div className="flex flex-col gap-1">
          <label htmlFor={ids.mic} className="font-medium">Microphone notes <span className="text-ink-soft font-normal">(optional)</span></label>
          <textarea id={ids.mic} value={values.mic_notes} onChange={(e) => set('mic_notes', e.target.value)} rows={3} placeholder="Where the microphone stood" />
        </div>

        <div className="flex flex-col">
          <label className="min-h-12 font-medium">
            <input type="checkbox" checked={values.private} onChange={(e) => set('private', e.target.checked)} aria-describedby={ids.private} />
            Private
          </label>
          <p id={ids.private}>Then only you can see and hear this piano.</p>
          <p role="status" className="empty:hidden">{publicLine(before, values, piano === null)}</p>
        </div>

        {submitted && !saving && failure && (
          <FieldError role="alert">{failure.title} {failure.hint ?? ''}</FieldError>
        )}

        <DialogActions onCancel={onClose} busy={saving} saveLabel={piano ? undefined : 'Create piano'} />
      </form>
    </Dialog>
  );
};

export default PianoForm;
