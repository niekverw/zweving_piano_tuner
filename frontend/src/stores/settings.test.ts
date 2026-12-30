import { describe, it, expect, beforeEach } from 'vitest';
import { parseSettings, DEFAULT_SETTINGS, useSettings } from './settings';

describe('settings', () => {
  beforeEach(() => localStorage.clear());

  it('uses defaults for missing or broken storage', () => {
    expect(parseSettings(null)).toEqual(DEFAULT_SETTINGS);
    expect(parseSettings('{nope')).toEqual(DEFAULT_SETTINGS);
  });

  it('maps the old dial setting to the scope', () => {
    expect(parseSettings(JSON.stringify({ meterStyle: 'arc' })).meterStyle).toBe('scope');
  });

  it('keeps valid values and drops invalid ones one by one', () => {
    expect(parseSettings(JSON.stringify({ autoAdvance: false, meterStyle: 'bar', sensitivityThreshold: 7 })))
      .toEqual({ ...DEFAULT_SETTINGS, autoAdvance: false });
    expect(parseSettings(JSON.stringify({ meterStyle: 'strobe', sensitivityThreshold: 0.3 })))
      .toMatchObject({ meterStyle: 'strobe', sensitivityThreshold: 0.3 });
  });

  it('reads back whether Compare draws the notes as recorded', () => {
    useSettings.getState().set('compareRecorded', true);
    expect(parseSettings(localStorage.getItem('pianotuner.settings')).compareRecorded).toBe(true);
    useSettings.getState().set('compareRecorded', false);
  });

  it('still reads settings saved with a preference that no longer exists', () => {
    expect(parseSettings(JSON.stringify({ showBeatTraces: true, autoAdvance: false }))).toEqual({ ...DEFAULT_SETTINGS, autoAdvance: false });
  });

  it('stores every setting and nothing else', () => {
    useSettings.getState().set('playOnKeyPress', true);
    const stored = JSON.parse(localStorage.getItem('pianotuner.settings')!);
    expect(Object.keys(stored).sort()).toEqual(Object.keys(DEFAULT_SETTINGS).sort());
    useSettings.getState().set('playOnKeyPress', false);
  });
});
