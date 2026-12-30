/**
 * The one button that marks and unmarks the string shown. "Mark tuned" saves the last steady reading, or no value when
 * there is none, and goes on; "Unmark" removes the mark and stays. A string is shown as marked only once the server has
 * saved it; what failed stays on screen until it has been done after all.
 */
import { useRef, useState } from 'react';
import { useSessionStore } from '../../stores/session';
import { useInputStore } from '../../stores/input';
import { midiToNoteName } from '../../utils/midi';
import { signedCents } from '../../utils/cents';
import { stringKey, type StringKey } from '../../shared/guideOrder';
import type { Step } from '../../shared/strings';
import type { StringTuningUpdate } from '../../types';
import { updateSteadyReading, markFor, readingLine, type ShownNumber, type SteadyState, type StringMark } from './guide/steadyReading';
import { afterSentence, stringTitle } from './guide/words';
import type { useGuidePosition } from './guide/useGuidePosition';
import type { TuneTarget } from './useTuneTarget';
import { pitchShift } from '../../shared/pianoPitch';
import type { useLiveTuning } from './useLiveTuning';

interface MarkingInput {
  guide: ReturnType<typeof useGuidePosition>;
  target: TuneTarget;
  live: ReturnType<typeof useLiveTuning>;
}

/** What was asked of the server: a mark to save, or (null) a mark to remove. */
interface Change { step: Step; payload: StringTuningUpdate | null }

/** After a change the button does nothing for this long: a double press must not mark the next string, or undo itself. */
export const PRESS_PAUSE_MS = 1000;

/** "C4 center string" */
const nameOf = (step: Step) => `${midiToNoteName(step.midi)} ${stringTitle(step).toLowerCase()}`;

/** The one message about the last action, shown in place under the buttons. */
type MarkMessage =
  | { kind: 'failed'; text: string; retry: () => void }
  | { kind: 'saved'; text: string; hint: string | null };

export function useMarking({ guide, target, live }: MarkingInput) {
  const { step } = guide;
  const mic = useInputStore((s) => s.active?.deviceId ?? '');
  const marks = useSessionStore((s) => s.tuningMarks);
  const saveMark = useSessionStore((s) => s.saveMark);
  const removeMark = useSessionStore((s) => s.removeMark);
  const key = step ? stringKey(step) : null;

  const steady = useRef<SteadyState | null>(null);
  if (step) {
    steady.current = updateSteadyReading(steady.current, {
      step, targetHz: target.targetHz, mic, playback: live.isPlaying, guidance: live.guidance,
    });
  }
  const reading = step ? steady.current?.reading ?? null : null;

  // Position and guide as they are when a save comes back.
  const latest = useRef({ key, next: guide.next });
  latest.current = { key, next: guide.next };
  const inFlight = useRef(new Set<StringKey>());
  const changedAt = useRef(-Infinity);
  const [unsaved, setUnsaved] = useState<ReadonlyMap<StringKey, Change>>(new Map());
  const [saved, setSaved] = useState<{ key: StringKey; text: string; hint: string | null } | null>(null);

  const forget = (of: StringKey) => setUnsaved((u) => { const n = new Map(u); n.delete(of); return n; });

  const send = async (of: Change) => {
    const { step: { midi, string }, payload } = of;
    const id = stringKey(of.step);
    // Pressing twice does it once.
    if (inFlight.current.has(id)) return;
    inFlight.current.add(id);
    setSaved(null);
    const ok = await (payload ? saveMark(midi, string, payload) : removeMark(midi, string));
    inFlight.current.delete(id);
    if (!ok) {
      setUnsaved((u) => new Map(u).set(id, of));
      return;
    }
    forget(id);
    changedAt.current = performance.now();
    if (!payload) return;
    const { cents, one_estimate: estimate } = payload;
    setSaved({
      key: id,
      hint: afterSentence(of.step),
      text: cents === null
        ? `Marked ${nameOf(of.step)} without a reading.`
        : `Marked ${nameOf(of.step)} at ${signedCents(cents)} ¢${estimate ? ', estimated' : ''}.`,
    });
    if (latest.current.key === id) latest.current.next();
  };

  /** The target against A4 = 440, which is how the target of a mark is kept: it stays comparable at another pitch. */
  const targetCents = target.cents === null ? null : target.cents + pitchShift(target.a4);

  const markWith = (mark: StringMark) => {
    if (!step) return;
    void send({
      step,
      payload: {
        cents: mark.cents, one_estimate: mark.oneEstimate,
        target_cents: targetCents, target_method: target.active, target_profile: target.profile,
      },
    });
  };

  const current = marks.find((m) => step && m.midi_note === step.midi && m.string === step.string) ?? null;
  /** A target that moved since the mark: the error the marked pitch would have now. */
  const moved = current && current.cents !== null && current.target_cents !== null && targetCents !== null
    && Math.abs(current.target_cents - targetCents) >= 0.05
    ? current.cents + current.target_cents - targetCents : null;

  const failed = unsaved.values().next().value;
  let message: MarkMessage | null = null;
  if (failed) message = { kind: 'failed', text: `${failed.payload ? 'Not saved' : 'Not unmarked'}: ${nameOf(failed.step)}.`, retry: () => { void send(failed); } };
  // Back on the string itself, the line below says how it was marked.
  else if (saved && saved.key !== key && !reading) message = { kind: 'saved', text: saved.text, hint: saved.hint };

  let status: string | null = null;
  if (current) {
    status = current.cents === null ? 'Marked without a reading.' : `Marked at ${signedCents(current.cents)} ¢.`;
    if (moved !== null) status += ` The target moved, so it’s ${signedCents(moved)} ¢ now.`;
  }

  return {
    message,
    /** How the string is marked, or what the button would save where the large number does not say it. */
    status: (number: ShownNumber | null) => status ?? readingLine(steady.current, number),
    marked: current !== null,
    /** What the button and its key do. */
    toggle: () => {
      if (!step || performance.now() - changedAt.current < PRESS_PAUSE_MS) return;
      if (current) void send({ step, payload: null });
      else markWith(markFor(steady.current));
    },
    /** The button was something else until now (Start mic on a phone): the second tap of a double tap must not mark. */
    pause: () => { changedAt.current = performance.now(); },
    /** Marks and goes on only with a steady reading: for going on automatically. */
    markReading: () => { if (reading && !current) markWith(reading); },
  };
}
