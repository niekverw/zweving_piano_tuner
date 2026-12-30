/** Everything the Tune page knows: the position, the target, what is heard, and the one view of it that is drawn. */
import { useRef } from 'react';
import { useAnalyserNode } from '../../audio/useAnalyserNode';
import type { AudioEngine } from '../../audio/audioEngine';
import { useGuidePosition } from './guide/useGuidePosition';
import { useTuneTarget } from './useTuneTarget';
import { useLiveTuning } from './useLiveTuning';
import { useLoudness } from './useLoudness';
import { useHeldVerdict } from './useHeldVerdict';
import { useThrottledValue } from './useThrottledValue';
import { useMarking } from './useMarking';
import { tuneView, type TargetState } from './tuneView';

export function useTunePage(engine: AudioEngine | null, isRunning: boolean) {
  const guide = useGuidePosition();
  const { step } = guide;
  const key = step ? `${step.midi}:${step.string}` : '';
  const target = useTuneTarget(step?.midi ?? null);
  const live = useLiveTuning(step, engine, isRunning, target.targetHz);
  // One large FFT (about 1.3 Hz per bin at 44100 Hz) for the peak meter and the beat traces; its samples give the
  // loudness that the graphs draw.
  const analyser = useAnalyserNode(engine, 32768, 0.0);
  const loudness = useLoudness(analyser, key);

  const targetState: TargetState = target.targetHz !== null ? { kind: 'ready', targetHz: target.targetHz }
    : target.noTarget ? { kind: 'none' } : { kind: 'pending' };
  const now = step
    ? tuneView({ guidance: live.guidance, step, target: targetState, fit: live.fit })
    : null;
  const marking = useMarking({ guide, target, live });
  return { guide, key, target, live, analyser, loudness, now, marking };
}

export type TunePageModel = ReturnType<typeof useTunePage>;

/** What is drawn of a view: the verdict held back until it has lasted, the digits slowed down to be readable. */
export function useShownView(heard: NonNullable<TunePageModel['now']>, key: string, frozen = false) {
  // While frozen (the app's own chime is sounding) the screen keeps what it had.
  const kept = useRef(heard);
  if (!frozen || kept.current.step !== heard.step) kept.current = heard;
  const now = kept.current;
  const view = useHeldVerdict(now, key);
  // A new verdict takes the digits of its own moment, so the sign can never contradict the arrow.
  const cents = useThrottledValue(view.cents, 250, `${key}/${view.headline}`);
  return { view, cents };
}
