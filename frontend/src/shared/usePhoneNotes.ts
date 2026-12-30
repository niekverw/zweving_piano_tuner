import { useInputStore } from '../stores/input';
import { useSessionStore } from '../stores/session';

/** What must stay in sight on a phone while tuning and recording, in few words. The settings say more about the sound. */
export function usePhoneNotes(): string[] {
  const trying = useSessionStore((s) => s.currentSession?.mine === false);
  const processed = useInputStore((s) => (s.active?.processingOn.length ?? 0) > 0);
  return [...(trying ? ['Trying out: nothing is saved'] : []), ...(processed ? ['Sound changed: see Settings'] : [])];
}
