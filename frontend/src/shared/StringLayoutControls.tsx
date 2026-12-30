import React, { useId, useState } from 'react';
import Segmented from '../components/Segmented';
import { computeLayout, isWhiteKey } from '../components/PianoKeyboard';
import { midiToNoteName } from '../utils/midi';
import { stringsOf, type KeyRange, type StringCount, type StringLayout } from './strings';
import { mostStrings, stringTotal, withMost, withSinglesEnd } from './layoutChoice';

interface Props {
  range: KeyRange;
  layout: StringLayout;
  onChange: (layout: StringLayout) => void;
}

type Border = 'singles' | 'pairs';
const GROUP = { 1: 'Single', 2: 'Pairs', 3: 'Threes' } as const;

const notes = (from: number, to: number) => Array.from({ length: Math.max(0, to - from + 1) }, (_, i) => from + i);

/** How many strings each note has: the two borders by name, with a small keyboard that pointers can set them on. */
const StringLayoutControls: React.FC<Props> = ({ range, layout, onChange }) => {
  const id = useId();
  const [picking, setPicking] = useState<Border | null>(null);
  const { key_min: low, key_max: top } = range;
  const most = mostStrings(layout, range);
  const keys = notes(low, top);
  const counts = keys.map((midi) => stringsOf(midi, layout).length as StringCount);
  const groups = ([1, 2, 3] as const).map((n) => ({ n, keys: keys.filter((_, i) => counts[i] === n) })).filter((g) => g.keys.length > 0);

  const set = (border: Border, midi: number) => onChange(border === 'singles'
    ? withSinglesEnd(layout, range, midi)
    : { singlesEnd: layout.singlesEnd, pairsEnd: Math.max(midi, layout.singlesEnd) });

  const row = (border: Border, label: string, none: { value: number; label: string }) => (
    <div className="flex flex-wrap items-center gap-2">
      <label htmlFor={`${id}-${border}`} className="w-40">{label}</label>
      <select id={`${id}-${border}`} value={border === 'singles' ? layout.singlesEnd : layout.pairsEnd} onChange={(e) => set(border, Number(e.target.value))} className="w-32!">
        <option value={none.value}>{none.label}</option>
        {notes(none.value + 1, top - 1).map((m) => <option key={m} value={m}>{midiToNoteName(m)}</option>)}
      </select>
      <button type="button" className="btn" aria-pressed={picking === border} onClick={() => setPicking(picking === border ? null : border)}>
        {picking === border ? 'Click a key below' : 'Set on the keyboard'}
      </button>
    </div>
  );

  const board = computeLayout(low, top, 1000);
  const percent = (x: number) => `${(x / board.totalWidth) * 100}%`;
  const end = picking === 'pairs' ? layout.pairsEnd : layout.singlesEnd;
  const drawn = [...board.whites, ...board.blacks];
  const leftOf = (midi: number) => drawn.find((k) => k.midi === midi)?.x ?? 0;

  return (
    <div className="flex flex-col gap-3">
      <div className="flex flex-wrap items-center gap-2">
        <span className="w-40" aria-hidden="true">Most strings per note</span>
        <Segmented
          label="Most strings per note"
          hideLabel
          options={[{ value: '1', label: '1' }, { value: '2', label: '2' }, { value: '3', label: '3' }]}
          value={String(most)}
          onChange={(v) => onChange(withMost(layout, range, Number(v) as StringCount))}
        />
      </div>
      {most > 1 && row('singles', 'Single strings up to', { value: low - 1, label: 'None' })}
      {most > 2 && row('pairs', 'Pairs up to', { value: layout.singlesEnd, label: 'No pairs' })}
      {/* For pointers only; the lists above do the same by keyboard. */}
      <div aria-hidden="true">
        <div className="relative h-16">
          {drawn.map(({ midi, x }) => (
            <i
              key={midi}
              data-midi={midi}
              onPointerDown={() => { if (picking) set(picking, midi); }}
              className={`absolute top-0 border border-line ${isWhiteKey(midi) ? 'h-full' : 'h-10 bg-ink z-1'} ${midi === end && most > 1 ? 'outline-3 outline-ink z-2' : ''} ${picking ? 'cursor-pointer' : ''}`}
              style={{ left: percent(x), width: percent(board.whiteWidth * (isWhiteKey(midi) ? 1 : 0.62)) }}
            />
          ))}
        </div>
        <div className="relative h-4">
          {groups.map((g, i) => {
            const from = leftOf(g.keys[0]);
            const to = i === groups.length - 1 ? board.totalWidth : leftOf(groups[i + 1].keys[0]);
            return (
              <div key={g.n} className="absolute top-1 flex flex-col gap-px px-px" style={{ left: percent(from), width: percent(to - from) }}>
                {Array.from({ length: g.n }, (_, s) => <i key={s} className="block h-px bg-ink" />)}
              </div>
            );
          })}
        </div>
      </div>
      <p role="status" className="flex flex-wrap items-baseline gap-x-6">
        <b>{stringTotal(layout, range)} strings</b>
        {groups.map((g) => (
          <span key={g.n} className="text-sm text-ink-soft">
            {GROUP[g.n]}: {midiToNoteName(g.keys[0])}–{midiToNoteName(g.keys[g.keys.length - 1])}, {g.keys.length} {g.keys.length === 1 ? 'note' : 'notes'}
          </span>
        ))}
      </p>
    </div>
  );
};

export default StringLayoutControls;
