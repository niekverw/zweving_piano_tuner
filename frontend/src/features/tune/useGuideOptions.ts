/**
 * The guide's three options, all off unless switched on in Settings. Each reads only what is on screen (the held
 * verdict), so none can act on something the person was never shown.
 *
 * Chime: once when the pitch comes right; it sounds again only after it was out. The microphone is
 * off while it sounds, and the screen stays as it was, so the app never measures itself.
 *
 * Go on by itself: marks the string, and so goes to the next, once IN TUNE has stood without a break for
 * AUTO_MARK_MS with the pitch inside 1.5 ¢, on a string not yet marked, and never on an estimate or a playback. Never on
 * a unison either: whether the beats are gone is for the ear.
 *
 * Follow the key I play: moves to another note once it has been heard steadily for FOLLOW_MS.
 */
import { useEffect, useRef } from 'react';
import type { AudioEngine } from '../../audio/audioEngine';
import { AUTO_MARK_MS, useSettings } from '../../stores/settings';
import { useSessionStore } from '../../stores/session';
import { IN_TUNE_ENTER_CENTS } from './tuneState';
import { isUnisonStep } from '../../shared/strings';
import type { HeldView } from './verdictHold';

export const FOLLOW_MS = 1000;
/** A short tone, and the time the screen waits: the tone, its echo and the microphone filling up again. */
const CHIME_HZ = 1047;
const CHIME_S = 0.15;
const DEAF_MS = 500;
const SETTLE_MS = 700;

function chime(ctx: AudioContext) {
  const tone = ctx.createOscillator();
  const gain = ctx.createGain();
  tone.frequency.value = CHIME_HZ;
  gain.gain.setValueAtTime(0.2, ctx.currentTime);
  gain.gain.exponentialRampToValueAtTime(0.001, ctx.currentTime + CHIME_S);
  tone.connect(gain).connect(ctx.destination);
  tone.start();
  tone.stop(ctx.currentTime + CHIME_S);
}

interface Options {
  view: HeldView;
  /** The note and string on screen. */
  stringKey: string;
  engine: AudioEngine | null;
  playback: boolean;
  /** Something covers the page: nothing moves behind it. */
  paused: boolean;
  marked: boolean;
  /** Marks only with a steady reading. */
  mark: () => void;
  setDeaf: (deaf: boolean) => void;
}

export function useGuideOptions({ view, stringKey, engine, playback, paused, marked, mark, setDeaf }: Options): void {
  const { tuneChime, tuneAutoMark, tuneFollowKey } = useSettings();
  const piano = useSessionStore((s) => s.currentSession);
  const setSelectedMidi = useSessionStore((s) => s.setSelectedMidi);
  const live = !playback && !paused;
  const inTune = live && view.field === 'inTune' && !view.pending;

  const rang = useRef<string | null>(null);
  if (view.turn !== null) rang.current = null;
  useEffect(() => {
    if (!tuneChime || !inTune || !engine || rang.current === stringKey) return;
    rang.current = stringKey;
    const tracks = engine.stream?.getAudioTracks() ?? [];
    const hear = (on: boolean) => tracks.forEach((t) => { t.enabled = on; });
    setDeaf(true);
    hear(false);
    chime(engine.ctx);
    // Not cleared with the effect: the microphone must come back whatever happens to this string.
    setTimeout(() => hear(true), DEAF_MS);
    setTimeout(() => setDeaf(false), SETTLE_MS);
  }, [tuneChime, inTune, engine, stringKey, setDeaf]);

  const ripe = tuneAutoMark && inTune && !isUnisonStep(view.step) && !marked && !view.estimated && view.cents !== null && Math.abs(view.cents) <= IN_TUNE_ENTER_CENTS;
  const latestMark = useRef(mark);
  useEffect(() => { latestMark.current = mark; });
  useEffect(() => {
    if (!ripe) return;
    const timer = setTimeout(() => latestMark.current(), AUTO_MARK_MS);
    return () => clearTimeout(timer);
  }, [ripe, stringKey]);

  const other = tuneFollowKey && live ? view.switchToMidi : null;
  const onPiano = other !== null && piano !== null && other >= piano.key_min && other <= piano.key_max;
  useEffect(() => {
    if (!onPiano) return;
    const timer = setTimeout(() => setSelectedMidi(other), FOLLOW_MS);
    return () => clearTimeout(timer);
  }, [onPiano, other, setSelectedMidi]);
}
