import React, { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import type { KeyStatus, NoteMap } from '../types';
import { midiToNoteName } from '../utils/midi';
import { noteState, NOTE_FILL, NOTE_MARK, NOTE_STATE_LABEL, type NoteState } from './noteState';
import Estimated from './Estimated';
import { IconChevron, IconTick } from '../assets/icons';

const WHITE_POSITIONS = new Set([0, 2, 4, 5, 7, 9, 11]);
export const isWhiteKey = (midi: number): boolean => WHITE_POSITIONS.has(midi % 12);

/** The heights of the keys, and how wide a black key is beside a white one: the whole keyboard, and one octave for fingers. */
const SMALL = { white: 56, black: 35, blackWidth: 0.62 };
const LARGE = { white: 140, black: 88, blackWidth: 0.76 };
/** Under the keys: the C labels or the string dots, and the selected note's tag. */
const UNDER_KEYS = 24;
/** Room around the keys for the selection ring, which the scroller would otherwise cut off. */
const RING = 6;
/** Below this a white key is too narrow to hit; the keyboard then scrolls sideways instead. */
const MIN_WHITE_WIDTH = 14;
/** Black key offset from the boundary between its two white neighbours, as a fraction of key width. */
const BLACK_SHIFT: Record<number, number> = { 1: -0.08, 3: 0.08, 6: -0.08, 8: 0, 10: 0.08 };

interface PianoKeyboardProps {
  keyMin?: number;
  keyMax?: number;
  keyStatuses?: NoteMap<KeyStatus>;
  /** Recorded notes without a usable value. */
  notMeasuredNotes?: ReadonlySet<number>;
  /** Notes whose measurement assumed a value. */
  estimatedNotes?: ReadonlySet<number>;
  /** The note being recorded now: a dot. */
  recordingMidi?: number | null;
  /** Keys without a recording that are to be recorded first: a ring. */
  marked?: ReadonlySet<number>;
  /** Given on Tune: the keys then show tuning progress and nothing about the recordings. */
  progress?: NoteMap<StringProgress>;
  selectedMidi?: number | null;
  onKeyClick?: (midi: number) => void;
  /** One octave for a finger: high keys with their names, a seventh of the width each, without the buttons beside them. */
  large?: boolean;
}

/** How many of a note's strings are tuned. */
interface StringProgress { tuned: number; total: number }

type TuningState = 'notStarted' | 'partly' | 'tuned';

export function tuningState(p: StringProgress | undefined): TuningState {
  if (!p || p.tuned <= 0) return 'notStarted';
  return p.tuned >= p.total ? 'tuned' : 'partly';
}

/** The mark of the recording check, inside a key or a legend swatch. */
const Mark: React.FC<{ state: NoteState }> = ({ state }) => (NOTE_MARK[state]
  ? <span aria-hidden="true" className={`kmark ${state === 'estimated' ? 'kmark-estimated' : ''}`}>{NOTE_MARK[state]}</span>
  : null);

interface Layout {
  whites: { midi: number; x: number }[];
  blacks: { midi: number; x: number }[];
  whiteWidth: number;
  totalWidth: number;
}

/** Position every key for a given available width. Pure, so it can be tested. */
export function computeLayout(keyMin: number, keyMax: number, availableWidth: number, blackShare = SMALL.blackWidth): Layout {
  const whiteMidis: number[] = [];
  for (let m = keyMin; m <= keyMax; m++) if (isWhiteKey(m)) whiteMidis.push(m);
  const count = Math.max(1, whiteMidis.length);
  const whiteWidth = Math.max(MIN_WHITE_WIDTH, availableWidth / count);
  const whites = whiteMidis.map((midi, i) => ({ midi, x: i * whiteWidth }));
  const blackWidth = whiteWidth * blackShare;
  const blacks: Layout['blacks'] = [];
  for (let m = keyMin; m <= keyMax; m++) {
    if (isWhiteKey(m)) continue;
    const left = whites.find((w) => w.midi === m - 1);
    // A black key at the very edge of the range has no white neighbour on the left: skip drawing offset.
    const boundary = left ? left.x + whiteWidth : (whites[0]?.x ?? 0);
    blacks.push({ midi: m, x: boundary - blackWidth / 2 + (BLACK_SHIFT[m % 12] ?? 0) * whiteWidth });
  }
  return { whites, blacks, whiteWidth, totalWidth: count * whiteWidth };
}

/** A button beside the small keyboard: as high as the keys and level with them. */
export const BESIDE_KEYS = { width: 48, height: SMALL.white, marginTop: RING };

export const PianoKeyboard: React.FC<PianoKeyboardProps> = ({
  keyMin = 21,
  keyMax = 108,
  keyStatuses = {},
  notMeasuredNotes,
  selectedMidi = null,
  estimatedNotes,
  recordingMidi = null,
  marked,
  progress,
  onKeyClick,
  large = false,
}) => {
  const size = large ? LARGE : SMALL;
  const scrollerRef = useRef<HTMLDivElement>(null);
  const keyRefs = useRef(new Map<number, HTMLButtonElement>());
  const [width, setWidth] = useState(900);

  useLayoutEffect(() => {
    const el = scrollerRef.current;
    if (!el) return;
    const measure = () => { if (el.clientWidth > 0) setWidth(el.clientWidth - 2 * RING); };
    measure();
    if (typeof ResizeObserver === 'undefined') return;
    const ro = new ResizeObserver(measure);
    ro.observe(el);
    return () => ro.disconnect();
  }, []);

  const layout = useMemo(() => {
    if (!large) return computeLayout(keyMin, keyMax, width);
    // The ends of a keyboard are not a whole octave: their keys are no wider than elsewhere.
    const whites = Array.from({ length: keyMax - keyMin + 1 }, (_, i) => keyMin + i).filter(isWhiteKey).length;
    return computeLayout(keyMin, keyMax, (width * whites) / 7, LARGE.blackWidth);
  }, [keyMin, keyMax, width, large]);

  // On narrow screens the keyboard scrolls: keep the selected key in view.
  const selectedX = useMemo(() => {
    if (selectedMidi === null) return null;
    const w = layout.whites.find((k) => k.midi === selectedMidi);
    if (w) return w.x + layout.whiteWidth / 2;
    const b = layout.blacks.find((k) => k.midi === selectedMidi);
    return b ? b.x + (layout.whiteWidth * size.blackWidth) / 2 : null;
  }, [selectedMidi, layout, size]);

  useEffect(() => {
    const el = scrollerRef.current;
    if (!el || selectedX === null || el.scrollWidth <= el.clientWidth + 1) return;
    el.scrollLeft = Math.max(0, Math.min(el.scrollWidth - el.clientWidth, selectedX - el.clientWidth / 2));
  }, [selectedX, layout.totalWidth]);

  const select = useCallback((midi: number, focus = false) => {
    onKeyClick?.(midi);
    if (focus) requestAnimationFrame(() => keyRefs.current.get(midi)?.focus());
  }, [onKeyClick]);

  const current = selectedMidi ?? keyMin;
  const prev = current > keyMin ? current - 1 : null;
  const next = current < keyMax ? current + 1 : null;

  const onKeyDown = (e: React.KeyboardEvent) => {
    let target: number;
    switch (e.key) {
      case 'ArrowLeft': case 'ArrowDown': target = Math.max(keyMin, current - 1); break;
      case 'ArrowRight': case 'ArrowUp': target = Math.min(keyMax, current + 1); break;
      case 'PageDown': target = Math.max(keyMin, current - 12); break;
      case 'PageUp': target = Math.min(keyMax, current + 12); break;
      case 'Home': target = keyMin; break;
      case 'End': target = keyMax; break;
      default: return;
    }
    e.preventDefault();
    if (target !== selectedMidi) select(target, true);
  };

  const renderKey = (midi: number, x: number, black: boolean) => {
    const state = noteState({ status: keyStatuses[midi], notMeasured: notMeasuredNotes?.has(midi), estimated: estimatedNotes?.has(midi) });
    const isSelected = midi === selectedMidi;
    const w = black ? layout.whiteWidth * size.blackWidth : layout.whiteWidth - 1;
    const note = midiToNoteName(midi);
    const tuning = progress ? tuningState(progress[midi]) : null;
    const strings = progress?.[midi];
    const recording = midi === recordingMidi;
    const words = [
      tuning === null ? NOTE_STATE_LABEL[state]
        : tuning === 'notStarted' ? 'not started' : tuning === 'tuned' ? 'tuned' : `${strings!.tuned} of ${strings!.total} strings tuned`,
      recording ? 'recording now' : null,
      marked?.has(midi) ? 'record this key first' : null,
    ].filter(Boolean).join(', ');
    return (
      <React.Fragment key={midi}>
      {isSelected && !large && <span className="pkey-tag" aria-hidden="true" style={{ left: x + w / 2 }}>{note}</span>}
      <button
        type="button"
        ref={(el) => { if (el) keyRefs.current.set(midi, el); else keyRefs.current.delete(midi); }}
        tabIndex={midi === current ? 0 : -1}
        aria-label={`${note}, ${words}`}
        title={`${note}: ${words}`}
        aria-pressed={isSelected}
        data-midi={midi}
        data-state={tuning ?? state}
        data-black={black ? 'true' : 'false'}
        className={`pkey pkey-${tuning ?? NOTE_FILL[state]} ${black ? 'pkey-black' : 'pkey-white'} ${isSelected ? 'pkey-selected' : ''} ${large ? 'pkey-large' : ''}`}
        style={{ left: x, width: w, height: black ? size.black : size.white, ...(tuning === 'partly' && { '--share': `${Math.round((100 * strings!.tuned) / strings!.total)}%` }) }}
        onClick={() => select(midi)}
      >
        {large && <span aria-hidden="true" className="pkey-name">{note}</span>}
        {recording ? <span aria-hidden="true" className="kmark kmark-recording" />
          : tuning === null && marked?.has(midi) ? <span aria-hidden="true" className="kmark kmark-first" />
          : tuning === null ? <Mark state={state} />
          : tuning === 'tuned' && <span aria-hidden="true" className="kmark kmark-tick"><IconTick size={13} /></span>}
      </button>
      </React.Fragment>
    );
  };

  const cLabels = layout.whites.filter((k) => k.midi % 12 === 0);

  return (
    <div role="group" aria-label="Piano keyboard" className="flex items-start gap-2" onKeyDown={onKeyDown}>
      {!large && <button
        type="button"
        className="btn shrink-0 p-0!"
        style={BESIDE_KEYS}
        aria-label={prev !== null ? `Previous note, ${midiToNoteName(prev)}` : 'Previous note'}
        disabled={prev === null}
        onClick={() => prev !== null && select(prev)}
      >
        <IconChevron size={20} className="rotate-180" />
      </button>}

      <div ref={scrollerRef} className="flex-1 min-w-0 overflow-x-auto overflow-y-hidden" style={{ padding: `${RING}px ${RING}px 0` }}>
        <div className="relative" style={{ width: layout.totalWidth, height: size.white + (large ? RING : UNDER_KEYS) }}>
          {layout.whites.map((k) => renderKey(k.midi, k.x, false))}
          {layout.blacks.map((k) => renderKey(k.midi, k.x, true))}
          {large ? null : progress
            ? [...layout.whites, ...layout.blacks].map((k) => <StringDots key={k.midi} strings={progress[k.midi]} hidden={k.midi === selectedMidi} left={k.x + (layout.whiteWidth * (isWhiteKey(k.midi) ? 1 : size.blackWidth)) / 2} />)
            : cLabels.map((k) => (
              <span key={k.midi} aria-hidden="true" className="absolute text-sm text-ink-soft pointer-events-none" style={{ left: k.x, top: size.white + 2 }}>
                {midiToNoteName(k.midi)}
              </span>
            ))}
        </div>
      </div>

      {!large && <button
        type="button"
        className="btn shrink-0 p-0!"
        style={BESIDE_KEYS}
        aria-label={next !== null ? `Next note, ${midiToNoteName(next)}` : 'Next note'}
        disabled={next === null}
        onClick={() => next !== null && select(next)}
      >
        <IconChevron size={20} className="" />
      </button>}
    </div>
  );
};

/** Under a key on Tune: one dot per string, filled when tuned. The selected key's tag takes their place. */
const StringDots: React.FC<{ strings: StringProgress | undefined; hidden: boolean; left: number }> = ({ strings, hidden, left }) => (strings && !hidden ? (
  <span aria-hidden="true" className="absolute flex flex-col gap-px -translate-x-1/2 pointer-events-none" style={{ left, top: SMALL.white + 4 }}>
    {Array.from({ length: strings.total }, (_, i) => <i key={i} className={`w-1 h-1 rounded-full border border-line ${i < strings.tuned ? 'bg-ink border-ink' : ''}`} />)}
  </span>
) : null);

/** An entry is listed when it applies: not when its count is zero. */
function legendShows(state: NoteState, counts?: Partial<Record<NoteState, number>>): boolean {
  return !counts || counts[state] !== 0;
}

const sentence = (words: string) => words[0].toUpperCase() + words.slice(1);

const Swatch: React.FC<{ fill: string; children?: React.ReactNode }> = ({ fill, children }) => (
  <span aria-hidden="true" className={`kswatch kswatch-${fill}`}>{children}</span>
);

const Count: React.FC<{ n: number | undefined }> = ({ n }) => (n === undefined ? null : <b className="font-semibold text-ink">{n}</b>);

/** One line: it scrolls on a narrow screen instead of wrapping, so that a count never moves the page. */
const LEGEND_LIST = 'flex min-w-0 items-center gap-x-5 h-6 overflow-x-auto whitespace-nowrap text-sm text-ink-soft';

const CHECK_STATES: NoteState[] = ['notRecorded', 'passed', 'doubtful', 'notMeasured', 'analysing'];

/**
 * Key to the recording check, with how many notes are in each state. An estimated note is OK. "Doubtful" stands right
 * after "Recording OK" here, so it's said without "Recording", and the list stays on one line.
 */
export const KeyLegend: React.FC<{ counts?: Partial<Record<NoteState, number>>; recording?: boolean; estimated?: boolean; first?: number }> = ({ counts, first = 0, recording = false, estimated = false }) => {
  // Analysing is listed only when the counts say there are some.
  const shown = CHECK_STATES.filter((s) => legendShows(s, counts) && (s !== 'analysing' || !!counts?.[s]));
  return (
    <div className="flex min-w-0 items-center gap-x-5 text-sm text-ink-soft">
    <ul className={LEGEND_LIST} aria-label="Key states">
      {shown.map((s) => (
        <li key={s} className="flex items-center gap-2">
          <Swatch fill={NOTE_FILL[s]}><Mark state={s} /></Swatch>
          {sentence(s === 'doubtful' ? s : NOTE_STATE_LABEL[s])}
          <Count n={counts?.[s]} />
        </li>
      ))}
      {first > 0 && <li className="flex items-center gap-2"><Swatch fill="notRecorded"><span className="kmark kmark-first" /></Swatch>Record first <Count n={first} /></li>}
      {recording && (
        <li className="flex items-center gap-2"><Swatch fill="notRecorded"><span className="kmark kmark-recording" /></Swatch>Recording</li>
      )}
    </ul>
    {/* Beside the list, which would cut its explanation off. */}
    {estimated && <Estimated sign />}
    </div>
  );
};

export type TuningCounts = Record<TuningState, number>;

/** Key to the tuning progress shown on Tune. */
export const TuningLegend: React.FC<{ counts: TuningCounts }> = ({ counts }) => (
  <ul className={LEGEND_LIST} aria-label="Key states">
    {counts.notStarted > 0 && <li className="flex items-center gap-2"><Swatch fill="notRecorded" />Not started <Count n={counts.notStarted} /></li>}
    {counts.tuned > 0 && (
      <li className="flex items-center gap-2">
        <Swatch fill="tuned"><span className="kmark kmark-tick"><IconTick size={13} /></span></Swatch>Tuned <Count n={counts.tuned} />
      </li>
    )}
    {/* Last: it comes and goes with every note, and moves nothing there. */}
    {counts.partly > 0 && <li className="flex items-center gap-2"><Swatch fill="partly" />Partly <Count n={counts.partly} /></li>}
  </ul>
);

export default PianoKeyboard;
