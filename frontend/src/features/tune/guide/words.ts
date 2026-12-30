/** The guide's sentences about one step, shared by the string selector, the drawing and the mute line. */
import { isUnisonStep, type Step, type StringName, type StringRole } from '../../../shared/strings';

/** The word on screen (US); `centre` is the stored name. */
export const stringWord = (name: StringName): string => (name === 'centre' ? 'center' : name);

const capital = (s: string) => s[0].toUpperCase() + s.slice(1);

export const stringLabel = (name: StringName): string => capital(stringWord(name));

export const stringTitle = (step: Step): string => (step.count === 1 ? 'Only string' : `${capital(stringWord(step.string))} string`);

/** `assumed`: how many strings the note has is a guess, and that is said. */
export const stepNumber = (step: Step, assumed = false): string => (assumed ? `${step.index + 1} of ${step.count}, assumed` : `String ${step.index + 1} of ${step.count}`);

export const ROLE_WORDS: Record<StringRole, string> = {
  tune: 'Tune this', reference: 'Match this', muted: 'Muted', absent: 'No string',
};

/** What to do before playing. */
export function muteSentence({ count, instruction: { mute, match } }: Step): string {
  if (count === 1) return 'There’s nothing to mute.';
  const muted = mute.length ? `Mute the ${mute.map(stringWord).join(' and ')} string${mute.length > 1 ? 's' : ''}.` : 'Take the mute out.';
  return match ? `${muted} Match the ${stringWord(match)} string.` : muted;
}

/** The aim of a string that sounds with another: heard, not measured. */
export const goalSentence = (step: Step): string | null => (isUnisonStep(step) ? 'Tune until you hear no difference between the strings.' : null);

/** What to do once a string is done, before the next note. */
export const afterSentence = ({ index, count }: Step): string | null => (count === 3 && index === 2 ? 'Take out the mutes and play all three.' : null);
