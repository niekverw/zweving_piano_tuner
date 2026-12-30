import type { MethodsResponse, ProfileInfo, ProfileList } from '../../types';
import methodsJson from './methods.json';
import profilesJson from './profiles.json';

/** The answers of `GET /api/methods` and `GET /api/profiles`, written by `python -m evaluation.golden` in backend/. */
export const methodsFixture = methodsJson as MethodsResponse;
export const profilesFixture = profilesJson as ProfileList;

/** A profile summary for tests; only what a test cares about needs to be given. */
export function profileSummary(over: Partial<ProfileInfo> & { name: string }): ProfileInfo {
  return { description: '', example: false, kind: 'stretch', overrides: [], settings_hash: over.name, measurement_hash: 'm', ...over };
}

export function profileList(...profiles: ProfileInfo[]): ProfileList {
  return { ...profilesFixture, profiles, invalid: {} };
}
