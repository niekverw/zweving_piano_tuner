import type { Page, Route } from '@playwright/test';
import { readFileSync } from 'node:fs';

const fixture = (name: string): unknown => JSON.parse(readFileSync(new URL(`../src/test/fixtures/${name}.json`, import.meta.url), 'utf8'));

export interface MockPiano {
  id: number; name: string; piano_make: string | null; piano_model: string | null;
  key_min: number; key_max: number; mic_notes: string | null; a4_hz: number; created_at: string;
  recorded_count: number; suspect_count: number; last_activity_at: string | null;
  single_string_max?: number; double_string_max?: number;
  mine: boolean; private: boolean; username: string | null; tune_to?: string | null; stretch?: string | null;
}

export function piano(id: number, extra: Partial<MockPiano> = {}): MockPiano {
  return {
    id, name: `Piano ${id}`, piano_make: null, piano_model: null, key_min: 21, key_max: 108, mic_notes: null, a4_hz: 440,
    created_at: '2026-01-01T00:00:00', recorded_count: 0, suspect_count: 0, last_activity_at: null,
    mine: true, private: false, username: 'anna', ...extra,
  };
}

export interface MockState {
  /** Who is signed in; null for nobody. Every write is then a 401, as on the server. */
  username: string | null;
  pianos: MockPiano[];
  /** note -> status, per piano id */
  statuses: Record<number, Record<string, string>>;
  /** Finished tuning runs per piano id (the list and the history answer with these). */
  runs: Record<number, unknown[]>;
  calls: string[];
  /** Strings marked as tuned, by "midi/string"; every mark of the one piano the tests tune. */
  marks: Record<string, Record<string, unknown>>;
}

/** Answers every /api request in memory. The real backend is never contacted. */
export async function mockApi(page: Page, initial: Partial<MockState> = {}): Promise<MockState> {
  const state: MockState = { username: 'anna', pianos: [], statuses: {}, runs: {}, calls: [], marks: {}, ...initial };
  let nextId = Math.max(0, ...state.pianos.map((p) => p.id)) + 1;
  // What the list says about each piano. The marks are of the one piano the tests tune.
  const listed = (p: MockPiano) => ({
    ...p,
    overview: {
      statuses: state.statuses[p.id] ?? {}, no_pitch: [],
      curves: [...new Set((state.runs[p.id] as { algorithm: string }[] | undefined)?.map((r) => r.algorithm))],
      marks: Object.values(state.marks),
    },
  });
  const json = (route: Route, body: unknown, status = 200) => route.fulfill({ status, json: body });

  await page.route(/^https?:\/\/[^/]+\/api\//, async (route) => {
    const req = route.request();
    const path = new URL(req.url()).pathname.replace(/^\/api/, '').replace(/\/$/, '');
    const method = req.method();
    state.calls.push(`${method} ${path}`);

    const open = method === 'GET' || /^\/(login|account|try\/\d+)$/.test(path) || path.endsWith('/tuning-run');
    if (!open && state.username === null) return json(route, { detail: 'Sign in to save.' }, 401);

    if (path === '/sessions' && method === 'GET') {
      return json(route, state.pianos.map(listed));
    }
    if (path === '/sessions' && method === 'POST') {
      const body = req.postDataJSON();
      const created = piano(nextId++, body);
      state.pianos.unshift(created);
      return json(route, created);
    }
    if (path === '/me') return json(route, { username: state.username });
    if (path === '/login' && method === 'DELETE') { state.username = null; return json(route, { detail: 'Signed out' }); }
    if (path === '/login' || path === '/account') {
      const { username, password } = req.postDataJSON();
      if (path === '/login' && password !== 'right one') return json(route, { detail: 'Wrong username or password.' }, 401);
      state.username = username;
      return json(route, { username });
    }
    // The method list and profiles are saved copies of the real responses (src/test/fixtures).
    if (path === '/methods') return json(route, fixture('methods'));
    if (path === '/profiles') return json(route, fixture('profiles'));
    let m = path.match(/^\/sessions\/(\d+)$/);
    if (m) {
      const p = state.pianos.find((x) => x.id === Number(m![1]));
      if (!p) return json(route, { detail: 'Session not found' }, 404);
      if (method === 'GET') return json(route, p);
      if (method === 'PATCH') { Object.assign(p, req.postDataJSON()); return json(route, p); }
      if (method === 'DELETE') { state.pianos = state.pianos.filter((x) => x !== p); return json(route, { detail: 'Session deleted' }); }
    }
    m = path.match(/^\/(\d+)\/analysis\/status$/);
    if (m) return json(route, state.statuses[Number(m[1])] ?? {});
    m = path.match(/^\/(\d+)\/analysis\/tuning-runs$/);
    if (m) return json(route, state.runs[Number(m[1])] ?? []);
    // Guided tuning.
    m = path.match(/^\/(\d+)\/tuning-progress(?:\/(\d+)\/(\w+))?$/);
    if (m) {
      const [, session, midi, string] = m;
      if (midi === undefined) {
        if (method === 'DELETE') state.marks = {};
        return json(route, Object.values(state.marks));
      }
      if (method === 'DELETE') { delete state.marks[`${midi}/${string}`]; return json(route, {}); }
      const mark = { ...req.postDataJSON(), session_id: Number(session), midi_note: Number(midi), string, tuned_at: '2026-01-03T10:00:00' };
      state.marks[`${midi}/${string}`] = mark;
      return json(route, mark);
    }
    if (/^\/\d+\/(analysis|recordings)$/.test(path)) return json(route, []);
    return json(route, { detail: 'Not mocked' }, 404);
  });
  return state;
}

/**
 * Finished runs for a piano: the Zweving curve in each stretch (mild, default, wide) and two other methods, all
 * with a deviation for every key. Wide stretches more than Normal, Normal more than Mild.
 */
export function stretchRuns(min = 21, max = 108): unknown[] {
  const curve = (scale: number) => {
    const out: Record<string, number> = {};
    for (let n = min; n <= max; n++) out[String(n)] = scale * (((n - 69) / 24) * Math.abs((n - 69) / 24) * 6 + (n - 69) / 30);
    return out;
  };
  const run = (id: number, algorithm: string, profile: string, scale: number) => ({
    id, session_id: 1, algorithm, status: 'done', created_at: `2026-01-02T10:00:0${id}`, error_message: null,
    deviations_json: curve(scale), notes: {}, settings_hash: 'abc1234', profile, engine_version: 'test',
    out_of_date: false, out_of_date_reason: null,
  });
  return [
    run(1, 'modelled_b', 'mild', 0.6), run(2, 'modelled_b', 'default', 1), run(3, 'modelled_b', 'wide', 1.6),
    run(4, 'railsback_pfd', 'default', 0.9), run(5, 'entropy', 'default', 1.1),
    run(6, 'modelled_b', 'even', 1.05), run(7, 'modelled_b', 'wide_even', 1.65),
  ];
}
