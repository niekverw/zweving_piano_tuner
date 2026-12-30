import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { onSignedOut, signIn, uploadRecording, createTuningRun, messageFromDetail, getSessions, analyzeRecording, deleteSession, ApiError } from './client';

const fetchMock = vi.fn();
beforeEach(() => { fetchMock.mockReset(); vi.stubGlobal('fetch', fetchMock); });
afterEach(() => vi.unstubAllGlobals());

const json = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), { status, headers: { 'Content-Type': 'application/json' } });

describe('request()', () => {
  it('uploadRecording goes through request() and does not set Content-Type for FormData', async () => {
    fetchMock.mockResolvedValue(json({ id: 1 }));
    await uploadRecording(3, 60, new Blob(['x']));
    const [url, init] = fetchMock.mock.calls[0];
    expect(url).toBe('/api/3/recordings/upload/60');
    expect(init.method).toBe('POST');
    expect(init.body).toBeInstanceOf(FormData);
    expect(new Headers(init.headers).has('Content-Type')).toBe(false);
  });

  it('sends a JSON content type for JSON bodies', async () => {
    fetchMock.mockResolvedValue(json({ id: 1 }));
    await createTuningRun(3, 'entropy');
    const [, init] = fetchMock.mock.calls[0];
    expect(new Headers(init.headers).get('Content-Type')).toBe('application/json');
    expect(init.body).toBe(JSON.stringify({ algorithm: 'entropy' }));
  });

  it('names the profile when there is one', async () => {
    fetchMock.mockImplementation(async () => json({ id: 1 }));
    await createTuningRun(3, 'modelled_b', 'wide');
    expect(fetchMock.mock.calls[0][1].body).toBe(JSON.stringify({ algorithm: 'modelled_b', profile: 'wide' }));
  });

  it('turns a FastAPI string detail into the error message', async () => {
    fetchMock.mockResolvedValue(json({ detail: 'Recording is already being analyzed' }, 409));
    await expect(analyzeRecording(1, 60)).rejects.toMatchObject({
      status: 409, message: 'Recording is already being analyzed',
    });
  });

  it('turns a 422 validation list into field messages', () => {
    const body = JSON.stringify({ detail: [{ loc: ['body', 'algorithm'], msg: 'unknown algorithm' }] });
    expect(messageFromDetail(422, body)).toBe('algorithm: unknown algorithm');
  });

  it('gives a plain message for non-JSON server errors', () => {
    expect(messageFromDetail(500, '<html>Internal Server Error</html>')).toMatch(/server had an error/i);
    expect(messageFromDetail(404, '')).toBe('Not found.');
  });

  it('reports an unreachable server readably', async () => {
    fetchMock.mockRejectedValue(new TypeError('Failed to fetch'));
    const err = await getSessions().catch((e) => e);
    expect(err).toBeInstanceOf(ApiError);
    expect(err.message).toMatch(/server can’t be reached/i);
  });

  it('says that a session has ended, but not when a password was wrong', async () => {
    const ended = vi.fn();
    onSignedOut(ended);
    fetchMock.mockImplementation(async () => json({ detail: 'No.' }, 401));
    await expect(signIn('a', 'b')).rejects.toMatchObject({ status: 401, message: 'No.' });
    expect(ended).not.toHaveBeenCalled();
    await expect(deleteSession(1)).rejects.toMatchObject({ status: 401, message: 'No.' });
    expect(ended).toHaveBeenCalledTimes(1);
  });
});
