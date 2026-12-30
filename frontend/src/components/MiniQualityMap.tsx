import React from 'react';
import type { KeyStatus, NoteMap } from '../types';
import { noteState, NOTE_FILL } from './noteState';
import { cssColor, type ColorRole } from '../theme';
import { isWhiteKey } from './PianoKeyboard';

interface MiniQualityMapProps {
  keyMin: number;
  keyMax: number;
  statuses: NoteMap<KeyStatus>;
  /** Recorded but no pitch measured: drawn grey, as on the main keyboard. */
  notMeasured?: ReadonlySet<number>;
  /** Spoken summary, e.g. "85 passed, 3 doubtful". */
  summary: string;
  /** In the field, twice as high as in a row. */
  tall?: boolean;
  /** On Record on a phone: the keys to record first, and the one in hand. */
  marked?: ReadonlySet<number>;
  selected?: number | null;
}

/** White and black key colour per fill. */
const COLORS: Record<(typeof NOTE_FILL)[keyof typeof NOTE_FILL], [ColorRole, ColorRole]> = {
  notRecorded: ['keyWhite', 'keyWhite'],
  passed: ['keyPassedWhite', 'keyPassedBlack'],
  doubtful: ['keyDoubtfulWhite', 'keyDoubtfulBlack'],
  notMeasured: ['keyUnmeasuredWhite', 'keyUnmeasuredBlack'],
};

/**
 * One thin bar per key in the keyboard's colours. The length says the state too: a doubtful note reaches the bottom,
 * one not measured is a stub, and one without a recording is only an outline.
 */
const MiniQualityMap: React.FC<MiniQualityMapProps> = ({ keyMin, keyMax, statuses, notMeasured, summary, tall = false, marked, selected = null }) => {
  const count = keyMax - keyMin + 1;
  const W = 1000;
  const barW = W / count;
  return (
    <svg
      viewBox={`0 0 ${W} 40`}
      preserveAspectRatio="none"
      className={`w-full block ${tall ? 'h-21' : 'h-10'}`}
      role="img"
      aria-label={`Recordings of ${count} keys: ${summary}`}
    >
      {Array.from({ length: count }, (_, i) => {
        const midi = keyMin + i;
        const white = isWhiteKey(midi);
        const fill = NOTE_FILL[noteState({ status: statuses[midi], notMeasured: notMeasured?.has(midi) })];
        const empty = fill === 'notRecorded';
        return (
          <React.Fragment key={midi}>
            <rect
              data-state={fill}
              x={i * barW + 0.8}
              y={0.5}
              width={barW - 1.6}
              height={fill === 'doubtful' ? 39 : fill === 'notMeasured' ? 10 : white ? 30 : 19}
              style={{ fill: empty ? 'none' : cssColor(COLORS[fill][white ? 0 : 1]), stroke: cssColor(empty ? 'line' : 'keyEdge') }}
              strokeWidth={empty ? 1.5 : 0.5}
              vectorEffect="non-scaling-stroke"
            />
            {marked?.has(midi) && midi !== selected && <rect x={i * barW + 2} y={18} width={barW - 4} height={9} style={{ fill: cssColor('ink') }} />}
            {midi === selected && <rect x={i * barW + 0.8} y={0.5} width={barW - 1.6} height={39} style={{ fill: cssColor('ink') }} />}
          </React.Fragment>
        );
      })}
    </svg>
  );
};

export default MiniQualityMap;
