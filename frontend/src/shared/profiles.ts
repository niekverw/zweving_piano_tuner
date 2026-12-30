import type { ProfileInfo, ProfileList } from '../types';

/** The profiles a person may pick: never the examples the backend marks `example: true`. */
export function selectableProfiles(list: ProfileList | null | undefined): ProfileInfo[] {
  return (list?.profiles ?? []).filter((p) => !p.example);
}

/** Profiles that are stretch presets (the backend marks them `kind: "stretch"`), in the order they are shown. */
const PRESET_ORDER = ['mild', 'default', 'wide'];
export function stretchPresets(list: ProfileList | null | undefined): ProfileInfo[] {
  const rank = (p: ProfileInfo) => { const i = PRESET_ORDER.indexOf(p.variant_of ?? p.name); return i < 0 ? PRESET_ORDER.length : i; };
  return selectableProfiles(list).filter((p) => p.kind === 'stretch').sort((a, b) => rank(a) - rank(b) || a.name.localeCompare(b.name));
}

/** The presets as the person sees them, with the even bass off or on: each preset, or its even version if it has one. */
export function presetsFor(all: readonly ProfileInfo[], evenBass: boolean): ProfileInfo[] {
  const plain = all.filter((p) => !p.variant_of);
  return evenBass ? plain.map((p) => all.find((v) => v.variant_of === p.name) ?? p) : plain;
}

/** True when every profile a person could pick is a stretch preset: then the presets replace the generic picker. */
export function onlyStretchPresets(list: ProfileList | null | undefined): boolean {
  const all = selectableProfiles(list);
  return all.length > 1 && stretchPresets(list).length === all.length;
}

/** The generic picker is shown only when there is a real choice that is not a set of stretch presets. */
export function showProfilePicker(list: ProfileList | null | undefined): boolean {
  return selectableProfiles(list).length > 1 && !onlyStretchPresets(list);
}

/** A preset's description is "Label: one line"; the words either side of the first colon, from the backend. */
export function presetWords(p: ProfileInfo): { label: string; line: string } {
  const i = p.description.indexOf(':');
  const fallback = p.name.charAt(0).toUpperCase() + p.name.slice(1);
  return i < 0 ? { label: fallback, line: p.description } : { label: p.description.slice(0, i).trim() || fallback, line: p.description.slice(i + 1).trim() };
}

/** The whole choice in words: "Normal", or "Normal, even bass" for the version with the even bass. */
export function presetName(p: ProfileInfo): string {
  return `${presetWords(p).label}${p.variant_of ? ', even bass' : ''}`;
}
