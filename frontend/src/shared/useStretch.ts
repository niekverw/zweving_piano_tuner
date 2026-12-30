import { useEffect } from 'react';
import { chosen, useSessionStore } from '../stores/session';
import { useProfiles } from '../stores/profiles';
import { recommendedId } from '../methods';
import { doneRunFor, type PreferredProfiles } from '../methods/runs';
import { onlyStretchPresets, presetsFor, stretchPresets } from './profiles';
import type { ProfileInfo, TuningRun } from '../types';

export interface Stretch {
  /** The presets are still being fetched: whether there are any is not known yet. */
  waiting: boolean;
  /** The method the presets apply to (the Zweving curve), or undefined before the method list is there. */
  methodId: string | undefined;
  /** Mild, Normal, Wide, in their plain or even-bass version. Empty when the server has no stretch presets. */
  presets: ProfileInfo[];
  /** Every preset, plain and even: for naming and sizing. */
  all: ProfileInfo[];
  /** The preset the person chose for this piano (the server default until they choose). */
  current: string;
  /** Which profile each method should be drawn and tuned with: feeds `latestDoneRunsByAlgorithm`. */
  preferred: PreferredProfiles;
  defaultProfile: string;
  /** Whether the steps that repeat below the string change are smoothed; undefined when the server cannot do that. */
  evenBass: boolean | undefined;
  /** Switch the even bass on or off, keeping the stretch. */
  setEvenBass: (on: boolean) => Promise<void>;
  /** Choose a preset. A finished, current run of it is used at once; otherwise the method is run with it. */
  select: (name: string) => Promise<void>;
  /** The finished run of the method with a preset, if there is one in `runs`. */
  runOf: (runs: readonly TuningRun[], name: string) => TuningRun | undefined;
}

/**
 * The stretch preset of the current piano: which presets exist, which one is chosen, and how to switch. One
 * place for Compare and Tune, so both read and change the same choice.
 */
export function useStretch(): Stretch {
  const session = useSessionStore((s) => s.currentSession);
  const runs = useSessionStore((s) => s.tuningRuns);
  const startTuningRun = useSessionStore((s) => s.startTuningRun);
  const list = useProfiles((s) => s.list);
  const loadProfiles = useProfiles((s) => s.load);
  const waiting = useProfiles((s) => s.list === null && !s.failed);
  useEffect(() => { void loadProfiles(); }, [loadProfiles]);

  const pianoId = session?.id ?? null;
  const stored = useSessionStore(chosen('stretch'));
  const chooseTuning = useSessionStore((s) => s.chooseTuning);
  const methodId = recommendedId();
  const defaultProfile = list?.default_profile ?? 'default';
  const runOf = (pool: readonly TuningRun[], name: string) => (methodId ? doneRunFor(pool, methodId, name, defaultProfile) : undefined);
  const all = onlyStretchPresets(list) ? stretchPresets(list) : [];
  // Normal (the server's default) until the person chooses; the newest run's profile is not a choice.
  const current = (all.find((p) => p.name === stored) ?? all.find((p) => p.name === defaultProfile) ?? all[0])?.name ?? defaultProfile;
  const evenOn = !!all.find((p) => p.name === current)?.variant_of;
  const presets = presetsFor(all, evenOn);

  const select = async (name: string) => {
    if (pianoId === null || !methodId) return;
    void chooseTuning({ stretch: name });
    // A finished run that is not out of date is just used. Otherwise the method runs again (the server may answer with a run it kept).
    const have = runOf(runs, name);
    if (have && have.out_of_date !== true) return;
    await startTuningRun(methodId, name === defaultProfile ? undefined : name);
  };

  return {
    waiting, methodId, presets, all, current, defaultProfile, select,
    evenBass: evenOn || all.some((p) => p.variant_of) ? evenOn : undefined,
    setEvenBass: async (on) => {
      const place = presets.findIndex((p) => p.name === current);
      const name = presetsFor(all, on)[place]?.name;
      if (name && name !== current) await select(name);
    },
    preferred: methodId && presets.length > 0 ? { [methodId]: current } : {},
    runOf,
  };
}
