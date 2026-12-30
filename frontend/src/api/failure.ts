import { ApiError, errorMessage } from './client';

/** A failure as the person sees it: what failed, what to do, and the raw text for the curious. */
export interface Failure {
  /** What did not work, in a plain sentence: "Could not save the piano." */
  title: string;
  /** What it probably means or what to try next; may be null. */
  hint: string | null;
  /** The raw message from the server or browser, shown only behind a "Technical detail" control. */
  detail: string | null;
  /** Present when trying the same thing again makes sense. */
  retry: (() => void) | null;
}

/**
 * Turn anything thrown by an API call into a Failure. `what` names the action that failed, as a
 * plain sentence ("Could not delete the piano."). The server's own text is kept as `detail`,
 * except where it is already a plain sentence for the person: about their input (400, 409, 422), or a limit of the site
 * (401, 403, 429, 507).
 */
export function describeFailure(e: unknown, what: string, retry: (() => void) | null = null): Failure {
  const raw = errorMessage(e);
  const status = e instanceof ApiError ? e.status : null;
  if (status === 0) {
    return { title: what, hint: 'The server can’t be reached. Check your connection, then try again.', detail: raw, retry };
  }
  if (status === 404) {
    return { title: what, hint: 'This no longer exists. It may have been deleted in another window.', detail: raw, retry: null };
  }
  if (status === 409 || status === 422 || status === 400 || status === 403 || status === 507) {
    return { title: what, hint: raw, detail: null, retry: null };
  }
  if (status === 401 || status === 429) return { title: what, hint: raw, detail: null, retry };
  if (status !== null && status >= 500) {
    return { title: what, hint: 'The server had a problem. Try again in a moment.', detail: raw, retry };
  }
  return { title: what, hint: null, detail: raw, retry };
}

/** A failure that is already a plain sentence (messages written by the app itself). */
export function plainFailure(message: string): Failure {
  return { title: message, hint: null, detail: null, retry: null };
}
