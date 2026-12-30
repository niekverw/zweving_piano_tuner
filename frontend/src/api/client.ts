import type {
  Me,
  TryResult,
  Session,
  StringTuning,
  SessionCreate,
  SessionUpdate,
  StringTuningUpdate,
  Recording,
  AnalysisResult,
  TuningRun,
  ProfileList,
  MethodsResponse,
} from '../types';

const BASE_URL = '/api';

/** An API failure with a readable message (taken from FastAPI's `detail` when present). */
export class ApiError extends Error {
  readonly status: number;
  constructor(status: number, message: string) {
    super(message);
    this.name = 'ApiError';
    this.status = status;
  }
}

/** The site does not allow it, or not now: no access, too often, or no room. */
export const isRefused = (e: unknown): boolean => e instanceof ApiError && [403, 429, 507].includes(e.status);

let signedOut = () => {};
/** What happens when the server no longer knows who is asking. */
export const onSignedOut = (listener: () => void): void => { signedOut = listener; };
/** The person was signed in and is not any more: says so, and gives the error for what failed. */
export function sessionEnded(message = 'Sign in to save.'): ApiError {
  signedOut();
  return new ApiError(401, message);
}

interface FastApiValidationItem {
  loc?: unknown[];
  msg?: string;
}

/** Turn a FastAPI error body into one readable sentence. */
export function messageFromDetail(status: number, bodyText: string): string {
  let detail: unknown;
  try {
    detail = (JSON.parse(bodyText) as { detail?: unknown }).detail;
  } catch {
    detail = undefined;
  }
  if (typeof detail === 'string' && detail.trim()) return detail;
  if (Array.isArray(detail) && detail.length > 0) {
    // 422 validation errors: [{loc: ['body', 'name'], msg: 'field required'}]
    return detail
      .map((d: FastApiValidationItem) => {
        const field = Array.isArray(d.loc) ? d.loc.filter((l) => l !== 'body').join('.') : '';
        return field ? `${field}: ${d.msg ?? 'invalid'}` : (d.msg ?? 'invalid value');
      })
      .join('; ');
  }
  if (status === 404) return 'Not found.';
  if (status === 429) return 'Too many requests. Wait a moment and try again.';
  if (status >= 500) return `The server had an error (${status}).`;
  return `Request failed (${status}).`;
}

/** Readable text for anything thrown by an API call. */
export function errorMessage(e: unknown): string {
  if (e instanceof Error && e.message) return e.message;
  return 'Something went wrong.';
}

async function send(path: string, options: RequestInit = {}): Promise<Response> {
  const headers = new Headers(options.headers);
  // JSON bodies get a JSON content type. FormData must NOT: the browser adds the multipart boundary.
  if (typeof options.body === 'string' && !headers.has('Content-Type')) {
    headers.set('Content-Type', 'application/json');
  }
  let response: Response;
  try {
    response = await fetch(`${BASE_URL}${path}`, { ...options, headers });
  } catch {
    throw new ApiError(0, 'The server can’t be reached.');
  }
  if (!response.ok) {
    const message = messageFromDetail(response.status, await response.text());
    // Signing in with a wrong password is a 401 too, but no session that ended.
    throw response.status === 401 && path !== '/login' ? sessionEnded(message) : new ApiError(response.status, message);
  }
  return response;
}

async function request<T>(path: string, options: RequestInit = {}): Promise<T> {
  const response = await send(path, options);
  if (response.status === 204) return undefined as T;
  const text = await response.text();
  return (text ? JSON.parse(text) : undefined) as T;
}

export async function getMe(): Promise<Me> {
  return request<Me>('/me');
}

/** Creates the account and signs in to it. 409 when the name is taken. */
export async function signUp(username: string, password: string): Promise<Me> {
  return request<Me>('/account', { method: 'POST', body: JSON.stringify({ username, password }) });
}

export async function signIn(username: string, password: string): Promise<Me> {
  return request<Me>('/login', { method: 'POST', body: JSON.stringify({ username, password }) });
}

export async function signOut(): Promise<void> {
  await request<unknown>('/login', { method: 'DELETE' });
}

/** Signs every other browser out. 403 when the current password is wrong. */
export async function changePassword(currentPassword: string, newPassword: string): Promise<void> {
  await request<unknown>('/account/password', { method: 'PUT', body: JSON.stringify({ current_password: currentPassword, new_password: newPassword }) });
}

/** What was measured on a piano, as a JSON file. No sound. */
export async function getPianoData(id: number): Promise<File> {
  const response = await send(`/sessions/${id}/download`);
  const name = /filename="([^"]+)"/.exec(response.headers.get('Content-Disposition') ?? '')?.[1] ?? `piano-${id}.json`;
  try {
    return new File([await response.blob()], name);
  } catch {
    throw new ApiError(0, 'The download stopped before the end.');
  }
}

export async function getSessions(): Promise<Session[]> {
  return request<Session[]>('/sessions/');
}

export async function getSession(id: number): Promise<Session> {
  return request<Session>(`/sessions/${id}`);
}

export async function createSession(data: SessionCreate): Promise<Session> {
  return request<Session>('/sessions/', {
    method: 'POST',
    body: JSON.stringify(data),
  });
}

export async function deleteSession(id: number): Promise<void> {
  await request<unknown>(`/sessions/${id}`, { method: 'DELETE' });
}

export async function updateSession(id: number, data: SessionUpdate): Promise<Session> {
  return request<Session>(`/sessions/${id}`, { method: 'PATCH', body: JSON.stringify(data) });
}

export async function resetSessionRecordings(id: number): Promise<void> {
  await request<unknown>(`/sessions/${id}/recordings`, { method: 'DELETE' });
}

export async function getTuningProgress(sessionId: number): Promise<StringTuning[]> {
  return request<StringTuning[]>(`/${sessionId}/tuning-progress`);
}

/** Marks a string tuned, replacing an earlier mark. `cents` null: marked without a reading. */
export async function markString(sessionId: number, midiNote: number, string: StringTuning['string'], mark: StringTuningUpdate): Promise<StringTuning> {
  return request<StringTuning>(`/${sessionId}/tuning-progress/${midiNote}/${string}`, { method: 'PUT', body: JSON.stringify(mark) });
}

export async function unmarkString(sessionId: number, midiNote: number, string: StringTuning['string']): Promise<void> {
  await request<unknown>(`/${sessionId}/tuning-progress/${midiNote}/${string}`, { method: 'DELETE' });
}

/** Forgets every mark of the piano. */
export async function clearTuningProgress(sessionId: number): Promise<void> {
  await request<unknown>(`/${sessionId}/tuning-progress`, { method: 'DELETE' });
}

export async function getRecordings(sessionId: number): Promise<Recording[]> {
  return request<Recording[]>(`/${sessionId}/recordings`);
}

function takeForm(midiNote: number, blob: Blob): FormData {
  const formData = new FormData();
  formData.append('file', blob, `note_${midiNote}.wav`);
  return formData;
}

export async function uploadRecording(sessionId: number, midiNote: number, blob: Blob): Promise<Recording> {
  return request<Recording>(`/${sessionId}/recordings/upload/${midiNote}`, { method: 'POST', body: takeForm(midiNote, blob) });
}

/** Measures a take and forgets it: for a piano that is not the person's own. Takes a few seconds. */
export async function tryRecording(midiNote: number, blob: Blob): Promise<TryResult> {
  return request<TryResult>(`/try/${midiNote}`, { method: 'POST', body: takeForm(midiNote, blob) });
}

/** Re-run the single-note analysis. 404 if there is no recording, 409 if it is already running. */
export async function analyzeRecording(sessionId: number, midiNote: number): Promise<unknown> {
  return request<unknown>(`/${sessionId}/recordings/${midiNote}/analyze`, { method: 'POST' });
}

export async function getAnalysisStatus(
  sessionId: number,
): Promise<Record<string, string>> {
  return request<Record<string, string>>(`/${sessionId}/analysis/status`);
}

export async function getAnalysisResults(sessionId: number): Promise<AnalysisResult[]> {
  return request<AnalysisResult[]>(`/${sessionId}/analysis`);
}

export async function createTuningRun(
  sessionId: number,
  algorithm: string,
  profile?: string,
): Promise<TuningRun> {
  return request<TuningRun>(`/${sessionId}/analysis/tuning-run`, {
    method: 'POST',
    body: JSON.stringify({ algorithm, ...(profile ? { profile } : {}) }),
  });
}

/** One run. A trial run (negative id) is only to be had this way, until the server forgets it (404). */
export async function getTuningRun(sessionId: number, runId: number): Promise<TuningRun> {
  return request<TuningRun>(`/${sessionId}/analysis/tuning-runs/${runId}`);
}

/** The current runs: the latest per method and profile, plus the last finished one while a newer run is busy or failed. */
export async function getTuningRuns(sessionId: number): Promise<TuningRun[]> {
  return request<TuningRun[]>(`/${sessionId}/analysis/tuning-runs`);
}

export async function getMethods(): Promise<MethodsResponse> {
  return request<MethodsResponse>('/methods');
}

export async function getProfiles(): Promise<ProfileList> {
  return request<ProfileList>('/profiles');
}

/**
 * URL of a note's recording. The path never changes when a note is re-recorded, so browsers may
 * reuse an old copy; `version` (the recording's updated_at, or anything that changes with every
 * new take) is part of the URL so a new take is always fetched. A version is required.
 */
export function getRecordingWavUrl(sessionId: number, midiNote: number, version: string | number): string {
  return `${BASE_URL}/${sessionId}/recordings/wav/${midiNote}?v=${encodeURIComponent(String(version))}`;
}
