/**
 * API types. Everything that the server sends is an alias of the generated types (`npm run gen:api`
 * writes `api/schema.ts` from the running backend's openapi.json); only what OpenAPI cannot say is
 * written here: the narrower note status.
 */
import type { components } from './api/schema';

type Schemas = components['schemas'];

/** A piano. `overview`: what the Pianos page says beyond the counts; it comes with the list only. */
export type Session = Schemas['SessionResponse'] & { overview?: Schemas['PianoOverview'] };
/** Optional text fields may be null: null clears the value on the server. */
export type SessionCreate = Schemas['SessionCreate'];
export type SessionUpdate = Schemas['SessionUpdate'];
export type StringTuningUpdate = Schemas['StringTuningUpdate'];
/** One string marked as tuned. */
export type StringTuning = Schemas['StringTuningResponse'];
export type AnalysisResult = Schemas['AnalysisResultResponse'];
export type TuningRun = Schemas['TuningRunResponse'];
/** What one note did in a run. */
export type NoteAccount = Schemas['NoteAccount'];
export type ProfileInfo = Schemas['ProfileSummary'];
export type ProfileList = Schemas['ProfilesResponse'];
export type Me = Schemas['MeResponse'];
/** A take that was measured and not kept. */
export type TryResult = Schemas['TryResponse'];
export type MethodsResponse = Schemas['MethodsResponse'];
export type MethodEntry = Schemas['MethodEntry'];
export type MethodAboutEntry = Schemas['MethodAbout'];

export type KeyStatus =
  | 'idle'
  | 'recording'
  | 'recorded'
  | 'analyzing'
  | 'done'
  | 'suspect';

/** The server types a recording's status as a plain string; the app knows the values. */
export type Recording = Omit<Schemas['RecordingResponse'], 'status'> & { status: KeyStatus };

export type NoteMap<T> = Record<number, T>;
