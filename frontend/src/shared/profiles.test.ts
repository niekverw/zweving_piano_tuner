import { describe, it, expect } from 'vitest';
import { selectableProfiles, showProfilePicker, presetsFor, stretchPresets, onlyStretchPresets, presetWords } from './profiles';
import { profileList, profileSummary, profilesFixture } from '../test/fixtures';

const p = (name: string, over: { example?: boolean; kind?: string | null } = {}) => profileSummary({ name, ...over });

describe('selectableProfiles', () => {
  it('never offers example profiles', () => {
    expect(selectableProfiles(profileList(p('default'), p('example_high_bass_B', { example: true }))).map((x) => x.name)).toEqual(['default']);
  });
});

describe('showProfilePicker', () => {
  it('hides the picker with one real profile, even when examples exist', () => {
    expect(showProfilePicker(profileList(p('default', { kind: null }), p('example_high_bass_B', { example: true })))).toBe(false);
    expect(showProfilePicker(null)).toBe(false);
  });
  it('shows it when more than one real profile exists and they are not all stretch presets', () => {
    expect(showProfilePicker(profileList(p('default', { kind: null }), p('bright', { kind: null }), p('ex', { example: true })))).toBe(true);
    expect(showProfilePicker(profileList(p('default'), p('bright', { kind: null })))).toBe(true);
  });
  it('is replaced by the stretch presets when every real profile is one', () => {
    expect(showProfilePicker(profilesFixture)).toBe(false);
    expect(onlyStretchPresets(profilesFixture)).toBe(true);
  });
});

describe('stretch presets', () => {
  it('are the real stretch profiles, mild then normal then wide, without the example', () => {
    const all = stretchPresets(profilesFixture);
    expect(presetsFor(all, false).map((x) => x.name)).toEqual(['mild', 'default', 'wide']);
    expect(presetsFor(all, true).map((x) => x.name)).toEqual(['mild_even', 'even', 'wide_even']);
    expect(presetsFor(all, true).map((x) => presetWords(x).label)).toEqual(['Mild', 'Normal', 'Wide']);
  });
  it('take their label and one-line description from the backend text', () => {
    const wide = stretchPresets(profilesFixture).find((x) => x.name === 'wide')!;
    expect(presetWords(wide).label).toBe('Wide');
    expect(presetWords(wide).line).toMatch(/the bass and at the top/);
  });
});
