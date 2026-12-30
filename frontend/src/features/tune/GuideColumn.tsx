import React from 'react';
import { midiToNoteName } from '../../utils/midi';
import type { Step, StringName } from '../../shared/strings';
import { muteSentence, stepNumber, stringTitle } from './guide/words';
import StringDiagram from './StringDiagram';
import StringSelector from './StringSelector';
import { IconTick } from '../../assets/icons';
import TextButton from '../../components/TextButton';
import type { Turn } from './tuneView';

interface GuideColumnProps {
  step: Step;
  /** The string boundaries are a proposal, not this piano's own. */
  assumed: boolean;
  /** This string is marked as tuned. */
  marked: boolean;
  /** What the target rests on, when it isn't a good recording of this note. */
  origin: string | null;
  turn: Turn | null;
  onChooseString: (string: StringName) => void;
  onStrings: () => void;
}

/** What to work on: the note, the step, the mutes, the drawing and the string buttons. */
const GuideColumn: React.FC<GuideColumnProps> = ({ step, assumed, marked, origin, turn, onChooseString, onStrings }) => {
  const note = midiToNoteName(step.midi);
  const mute = muteSentence(step);
  const direction = turn ? ` Turn the pin ${turn}.` : '';
  return (
    <div className="flex min-w-0 flex-col gap-1">
      <div className="flex items-center gap-2">
        <p className="text-note font-bold min-w-22 shrink-0 tracking-tighter">{note}</p>
        <div className="min-w-0">
          <p className="text-sm text-ink-soft whitespace-nowrap">{stepNumber(step, assumed)}</p>
          <h2 className="flex items-center gap-1 whitespace-nowrap">{stringTitle(step)}{marked && <IconTick size={20} className="shrink-0" />}</h2>
          <TextButton onClick={onStrings}>Strings per note</TextButton>
        </div>
      </div>
      <p className="h-11 text-sm leading-5 overflow-hidden">{mute}{origin && <b className="block">{origin}</b>}</p>
      <StringDiagram roles={step.roles} turn={turn} label={`${note}, ${stringTitle(step).toLowerCase()}, ${stepNumber(step).toLowerCase()}. ${mute}${direction}`} />
      <StringSelector step={step} marked={marked} onChoose={onChooseString} />
    </div>
  );
};

export default GuideColumn;
